import mongoose from 'mongoose';
import { Employee, Expense } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { parsePagination, paged, escapeRegex, round2 } from '../utils/helpers.js';
import { getNextSequence } from '../services/sequenceService.js';

export const getEmployees = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50 });
  const filter = {};

  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: rx }, { employeeCode: rx }, { phone: rx }, { email: rx }];
  }
  if (req.query.branch) filter.branch = req.query.branch;
  if (req.query.status) {
    filter.status = req.query.status;
  } else if (req.query.includeInactive !== 'true') {
    filter.status = { $nin: ['resigned', 'terminated'] };
  }

  const [employees, total] = await Promise.all([
    Employee.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('branch user'),
    Employee.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(employees, total, { page, limit }) });
});

export const createEmployee = asyncHandler(async (req, res) => {
  const { name, jobTitle, department, phone, email, address, branch, user, joinDate, salary, bankAccount, emergencyContact, notes } = req.body;
  if (!name) throw ApiError.badRequest('Employee name is required');

  const employeeCode = await getNextSequence('employeePrefix', 'EMP-');
  const emp = new Employee({
    employeeCode,
    name,
    jobTitle: jobTitle || 'Sales Associate & Fragrance Advisor',
    department: department || 'Retail Sales',
    phone,
    email,
    address,
    branch: branch || req.user?.branch || undefined,
    user: user || undefined,
    joinDate: joinDate ? new Date(joinDate) : new Date(),
    salary: salary != null && salary !== '' ? Number(salary) : 0,
    advanceBalance: 0,
    bankAccount,
    emergencyContact,
    notes,
    borrowHistory: [],
    payrollHistory: [],
  });

  await emp.save();
  res.status(201).json({ success: true, message: 'Employee profile created successfully', data: { employee: emp } });
});

export const updateEmployee = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, jobTitle, department, phone, email, address, branch, user, joinDate, salary, status, bankAccount, idProof, emergencyContact, notes } = req.body;

  const updateData = {};
  if (name !== undefined) updateData.name = name;
  if (jobTitle !== undefined) updateData.jobTitle = jobTitle;
  if (department !== undefined) updateData.department = department;
  if (phone !== undefined) updateData.phone = phone;
  if (email !== undefined) updateData.email = email;
  if (address !== undefined) updateData.address = address;
  if (joinDate !== undefined) updateData.joinDate = joinDate ? new Date(joinDate) : undefined;
  if (salary !== undefined && salary !== '') updateData.salary = Math.max(0, Number(salary) || 0);
  if (status !== undefined) updateData.status = status;
  if (bankAccount !== undefined) updateData.bankAccount = bankAccount;
  if (idProof !== undefined) updateData.idProof = idProof;
  if (emergencyContact !== undefined) updateData.emergencyContact = emergencyContact;
  if (notes !== undefined) updateData.notes = notes;
  if (branch !== undefined) {
    updateData.branch = typeof branch === 'object' ? branch?._id || null : branch || null;
  }
  if (user !== undefined) {
    updateData.user = typeof user === 'object' ? user?._id || null : user || null;
  }

  const emp = await Employee.findByIdAndUpdate(id, { $set: updateData }, { new: true, runValidators: true }).populate('branch user');
  if (!emp) throw ApiError.notFound('Employee not found');

  res.json({ success: true, message: 'Employee details updated successfully', data: { employee: emp } });
});

export const deleteEmployee = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const emp = await Employee.findByIdAndUpdate(id, { status: 'resigned' }, { new: true });
  if (!emp) throw ApiError.notFound('Employee not found');

  res.json({ success: true, message: 'Employee archived successfully' });
});

export const recordSalaryPayout = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { month, baseSalary, advanceDeduction, bonus, paymentMethod, reference, notes, recordAsExpense } = req.body;

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const emp = await Employee.findById(id).session(session);
    if (!emp) throw ApiError.notFound('Employee not found');

    const payoutMonth = month || new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
    const bSal = round2(Math.max(0, baseSalary !== undefined && baseSalary !== '' ? Number(baseSalary) : Number(emp.salary || 0)));
    const bon = round2(Math.max(0, Number(bonus) || 0));
    const requestedDed = Math.max(0, Number(advanceDeduction) || 0);
    const advDed = round2(Math.min(requestedDed, emp.advanceBalance || 0, bSal + bon));
    const netPaid = round2(Math.max(0, bSal - advDed + bon));

    let expenseRef = null;
    if (recordAsExpense !== false && netPaid > 0) {
      const expNumber = await getNextSequence('expensePrefix', 'EXP-');
      const expense = new Expense({
        number: expNumber,
        date: new Date(),
        category: 'salaries',
        amount: netPaid,
        paymentMethod: paymentMethod || 'bank',
        reference: reference || `SALARY-${emp.employeeCode}-${payoutMonth}`,
        payee: emp.name,
        description: `Salary payout for ${emp.name} (${emp.employeeCode}) for ${payoutMonth}. Base: Rs. ${bSal}, Deductions: Rs. ${advDed}, Bonus: Rs. ${bon}.`,
        branch: emp.branch || req.user?.branch,
        createdBy: req.user?._id,
      });
      await expense.save({ session });
      expenseRef = expense._id;
    }

    // Deduct advance balance oldest-first (FIFO — borrowHistory stores newest at index 0)
    if (advDed > 0) {
      emp.advanceBalance = round2(Math.max(0, (emp.advanceBalance || 0) - advDed));
      let remainingToSettle = advDed;
      for (let i = emp.borrowHistory.length - 1; i >= 0 && remainingToSettle > 0; i--) {
        const item = emp.borrowHistory[i];
        if (item.status !== 'settled') {
          const unSettled = round2(item.amount - (item.settledAmount || 0));
          if (remainingToSettle >= unSettled) {
            remainingToSettle = round2(remainingToSettle - unSettled);
            item.settledAmount = item.amount;
            item.status = 'settled';
          } else {
            item.settledAmount = round2((item.settledAmount || 0) + remainingToSettle);
            item.status = 'partially_deducted';
            remainingToSettle = 0;
          }
        }
      }
    }

    emp.payrollHistory.unshift({
      month: payoutMonth,
      baseSalary: bSal,
      advanceDeduction: advDed,
      bonus: bon,
      netPaid,
      paymentDate: new Date(),
      paymentMethod: paymentMethod || 'bank',
      reference,
      notes,
      expenseRef,
    });

    await emp.save({ session });
    await session.commitTransaction();

    await emp.populate('branch user');

    res.json({
      success: true,
      message: `Salary of Rs. ${netPaid.toLocaleString('en-IN')} paid successfully to ${emp.name}`,
      data: { employee: emp },
    });
  } catch (err) {
    if (session.inTransaction()) await session.abortTransaction();
    throw err;
  } finally {
    await session.endSession();
  }
});

export const recordBorrowAdvance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amount, date, reason, paymentMethod, notes } = req.body;

  const borrowAmount = round2(Number(amount));
  if (!Number.isFinite(borrowAmount) || borrowAmount <= 0) {
    throw ApiError.badRequest('Advance borrow amount must be greater than 0');
  }

  const emp = await Employee.findById(id);
  if (!emp) throw ApiError.notFound('Employee not found');

  emp.advanceBalance = round2((emp.advanceBalance || 0) + borrowAmount);

  emp.borrowHistory.unshift({
    amount: borrowAmount,
    date: date ? new Date(date) : new Date(),
    reason: reason || 'Salary advance / loan',
    status: 'pending',
    settledAmount: 0,
    paymentMethod: paymentMethod || 'cash',
    notes,
  });

  await emp.save();
  await emp.populate('branch user');

  res.json({
    success: true,
    message: `Advance borrow of Rs. ${borrowAmount.toLocaleString('en-IN')} recorded for ${emp.name}`,
    data: { employee: emp },
  });
});
