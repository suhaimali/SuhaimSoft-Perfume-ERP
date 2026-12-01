import mongoose from 'mongoose';
import { Product, ProductVariant, Warehouse, Brand, StockLevel } from '../models/index.js';
import { ApiError, asyncHandler } from '../utils/ApiError.js';
import { parsePagination, paged, escapeRegex } from '../utils/helpers.js';
import { adjustStock } from '../services/inventoryService.js';
import { logAudit } from '../services/notificationService.js';

const optionalNumber = (val, fallback = undefined) => {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const optionalObjectId = (val) => {
  if (val === '' || val === null || val === undefined) return undefined;
  return val;
};

export const getProducts = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    const matchingVariants = await ProductVariant.find({ $or: [{ sku: rx }, { barcode: rx }] }).select('product');
    const productIdsBySku = matchingVariants.map((v) => v.product);
    filter.$or = [
      { name: rx },
      { perfumeCode: rx },
      { fragranceName: rx },
      ...(productIdsBySku.length ? [{ _id: { $in: productIdsBySku } }] : []),
    ];
  }
  if (req.query.brand) filter.brand = req.query.brand;
  if (req.query.category) filter.category = req.query.category;
  if (req.query.gender) filter.gender = req.query.gender;
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';

  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('brand fragranceFamily category supplier')
      .populate('variants'),
    Product.countDocuments(filter),
  ]);

  res.json({ success: true, data: paged(products, total, { page, limit }) });
});

export const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id)
    .populate('brand fragranceFamily category supplier')
    .populate('variants');

  if (!product) throw ApiError.notFound('Product not found');
  res.json({ success: true, data: { product } });
});

export const createProduct = asyncHandler(async (req, res) => {
  const {
    name,
    perfumeCode,
    brand,
    fragranceName,
    fragranceFamily,
    category,
    gender,
    description,
    topNotes,
    heartNotes,
    baseNotes,
    supplier,
    image,
    variants = [],
    warehouseId,
  } = req.body;

  if (!name || !perfumeCode || !brand) {
    throw ApiError.badRequest('Product name, perfume code, and brand are required');
  }

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const existing = await Product.findOne({ perfumeCode: perfumeCode.trim().toUpperCase() }).session(session);
    if (existing) throw ApiError.conflict('A product with this perfume code already exists');

    const product = new Product({
      name,
      perfumeCode: perfumeCode.trim().toUpperCase(),
      brand,
      fragranceName,
      fragranceFamily: optionalObjectId(fragranceFamily),
      category: optionalObjectId(category),
      gender: gender || 'unisex',
      description,
      topNotes,
      heartNotes,
      baseNotes,
      supplier: optionalObjectId(supplier),
      image,
      createdBy: req.user?._id,
    });

    await product.save({ session });

    // Create variants if provided
    const createdVariants = [];
    let defaultWarehouse = null;
    if (warehouseId) {
      defaultWarehouse = await Warehouse.findById(warehouseId).session(session);
    }
    if (!defaultWarehouse) {
      defaultWarehouse =
        (await Warehouse.findOne({ isDefault: true }).session(session)) ||
        (await Warehouse.findOne().session(session));
    }

    for (const v of variants) {
      if (!v.sku || !String(v.sku).trim() || !v.sizeMl || v.retailPrice == null || v.retailPrice === '') {
        throw ApiError.badRequest('Each variant must have SKU, size in ml, and retail price');
      }

      const variant = new ProductVariant({
        product: product._id,
        name: v.name || `${v.sizeMl}ml ${v.concentration || 'EDP'}`,
        sku: String(v.sku).trim().toUpperCase(),
        barcode: v.barcode ? String(v.barcode).trim() : undefined,
        concentration: v.concentration || 'EDP',
        sizeMl: Number(v.sizeMl),
        purchaseCost: optionalNumber(v.purchaseCost, 0),
        retailPrice: Number(v.retailPrice),
        wholesalePrice: optionalNumber(v.wholesalePrice, undefined),
        discountPrice: optionalNumber(v.discountPrice, undefined),
        taxRate: optionalNumber(v.taxRate, 18),
        taxInclusive: v.taxInclusive ?? true,
        minStock: optionalNumber(v.minStock, 5),
        currentStock: 0,
        avgCost: optionalNumber(v.purchaseCost, 0),
      });

      await variant.save({ session });
      createdVariants.push(variant);

      // Record opening stock if specified
      const openingStock = Number(v.openingStock) || 0;
      if (openingStock > 0 && defaultWarehouse) {
        await adjustStock({
          variantId: variant._id,
          warehouseId: defaultWarehouse._id,
          quantity: openingStock,
          type: 'opening',
          reason: 'Initial opening stock',
          batchNo: v.batchNo || 'BATCH-001',
          expiryDate: v.expiryDate ? new Date(v.expiryDate) : undefined,
          unitCost: variant.purchaseCost,
          refModel: 'Product',
          refId: product._id,
          refNumber: product.perfumeCode,
          user: req.user,
          session,
        });
      }
    }

    await session.commitTransaction();
    session.endSession();

    await logAudit({
      user: req.user,
      action: 'create_product',
      module: 'products',
      entityId: product._id,
      entityRef: product.perfumeCode,
      description: `Created fragrance product ${product.name} (${product.perfumeCode}) with ${createdVariants.length} variants`,
      req,
    });

    const populated = await Product.findById(product._id)
      .populate('brand fragranceFamily category')
      .populate('variants');

    res.status(201).json({ success: true, message: 'Product created successfully', data: { product: populated } });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
});

export const updateProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    name,
    perfumeCode,
    brand,
    fragranceName,
    fragranceFamily,
    category,
    gender,
    description,
    topNotes,
    heartNotes,
    baseNotes,
    supplier,
    image,
    isActive,
  } = req.body;

  const updateData = {};
  const unsetData = {};

  if (name !== undefined) updateData.name = name;
  if (perfumeCode !== undefined) updateData.perfumeCode = String(perfumeCode).trim().toUpperCase();
  if (brand !== undefined && brand !== '') updateData.brand = brand;
  if (fragranceName !== undefined) updateData.fragranceName = fragranceName;
  if (gender !== undefined) updateData.gender = gender;
  if (description !== undefined) updateData.description = description;
  if (topNotes !== undefined) updateData.topNotes = topNotes;
  if (heartNotes !== undefined) updateData.heartNotes = heartNotes;
  if (baseNotes !== undefined) updateData.baseNotes = baseNotes;
  if (image !== undefined) updateData.image = image;
  if (isActive !== undefined) updateData.isActive = isActive;

  // Handle optional ObjectId fields cleanly (empty string unsets rather than throwing CastError)
  for (const [key, val] of Object.entries({ fragranceFamily, category, supplier })) {
    if (val === '' || val === null) {
      unsetData[key] = 1;
    } else if (val !== undefined) {
      updateData[key] = val;
    }
  }

  const updateOp = { $set: updateData };
  if (Object.keys(unsetData).length > 0) updateOp.$unset = unsetData;

  const product = await Product.findByIdAndUpdate(id, updateOp, { new: true, runValidators: true })
    .populate('brand fragranceFamily category')
    .populate('variants');

  if (!product) throw ApiError.notFound('Product not found');

  await logAudit({
    user: req.user,
    action: 'update_product',
    module: 'products',
    entityId: product._id,
    entityRef: product.perfumeCode,
    description: `Updated fragrance product ${product.name}`,
    req,
  });

  res.json({ success: true, message: 'Product updated successfully', data: { product } });
});

export const addVariant = asyncHandler(async (req, res) => {
  const { productId } = req.params;
  const v = req.body;

  if (!v.sku || !String(v.sku).trim() || !v.sizeMl || v.retailPrice == null || v.retailPrice === '') {
    throw ApiError.badRequest('SKU, size in ml, and retail price are required');
  }

  const product = await Product.findById(productId);
  if (!product) throw ApiError.notFound('Product not found');

  const variant = new ProductVariant({
    product: product._id,
    name: v.name || `${v.sizeMl}ml ${v.concentration || 'EDP'}`,
    sku: String(v.sku).trim().toUpperCase(),
    barcode: v.barcode ? String(v.barcode).trim() : undefined,
    concentration: v.concentration || 'EDP',
    sizeMl: Number(v.sizeMl),
    purchaseCost: optionalNumber(v.purchaseCost, 0),
    retailPrice: Number(v.retailPrice),
    wholesalePrice: optionalNumber(v.wholesalePrice, undefined),
    discountPrice: optionalNumber(v.discountPrice, undefined),
    taxRate: optionalNumber(v.taxRate, 18),
    taxInclusive: v.taxInclusive ?? true,
    minStock: optionalNumber(v.minStock, 5),
    currentStock: 0,
    avgCost: optionalNumber(v.purchaseCost, 0),
  });

  await variant.save();

  if (v.openingStock && Number(v.openingStock) > 0) {
    const warehouse = (await Warehouse.findOne({ isDefault: true })) || (await Warehouse.findOne());
    if (warehouse) {
      await adjustStock({
        variantId: variant._id,
        warehouseId: warehouse._id,
        quantity: Number(v.openingStock),
        type: 'opening',
        reason: 'Opening stock for new variant',
        unitCost: variant.purchaseCost,
        user: req.user,
      });
    }
  }

  res.status(201).json({ success: true, message: 'Variant added successfully', data: { variant } });
});

export const updateVariant = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const allowed = [
    'name',
    'sku',
    'barcode',
    'concentration',
    'sizeMl',
    'purchaseCost',
    'retailPrice',
    'wholesalePrice',
    'discountPrice',
    'taxRate',
    'taxInclusive',
    'hsnCode',
    'minStock',
    'reorderQty',
    'isActive',
  ];

  const variant = await ProductVariant.findById(id);
  if (!variant) throw ApiError.notFound('Variant not found');

  for (const key of allowed) {
    if (req.body[key] === undefined) continue;
    if (key === 'wholesalePrice' || key === 'discountPrice') {
      variant[key] = optionalNumber(req.body[key], undefined);
    } else if (key === 'sku' && typeof req.body[key] === 'string') {
      variant[key] = req.body[key].trim().toUpperCase();
    } else if (key === 'barcode') {
      variant[key] = req.body[key] ? String(req.body[key]).trim() : undefined;
    } else {
      variant[key] = req.body[key];
    }
  }

  await variant.save();
  res.json({ success: true, message: 'Variant updated successfully', data: { variant } });
});

export const searchVariants = asyncHandler(async (req, res) => {
  const q = req.query.q ? req.query.q.trim() : '';
  if (!q) {
    const variants = await ProductVariant.find({ isActive: true })
      .sort({ updatedAt: -1 })
      .limit(60)
      .populate({ path: 'product', populate: { path: 'brand category' } });
    return res.json({ success: true, data: { variants: variants.filter((v) => v.product) } });
  }

  const rx = new RegExp(escapeRegex(q), 'i');
  const matchingBrands = await Brand.find({ name: rx }).select('_id');
  const matchingBrandIds = matchingBrands.map((b) => b._id);

  const matchingProducts = await Product.find({
    $or: [
      { name: rx },
      { fragranceName: rx },
      { perfumeCode: rx },
      { brand: { $in: matchingBrandIds } },
    ],
  }).select('_id');
  const matchingProductIds = matchingProducts.map((p) => p._id);

  const variants = await ProductVariant.find({
    isActive: true,
    $or: [
      { sku: rx },
      { barcode: rx },
      { name: rx },
      { product: { $in: matchingProductIds } },
    ],
  })
    .limit(60)
    .populate({ path: 'product', populate: { path: 'brand category' } });

  res.json({ success: true, data: { variants: variants.filter((v) => v.product) } });
});

export const deleteProduct = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const product = await Product.findById(id);
  if (!product) throw ApiError.notFound('Product not found');

  const variants = await ProductVariant.find({ product: id }).select('_id');
  const variantIds = variants.map((v) => v._id);

  await StockLevel.deleteMany({ $or: [{ product: id }, { variant: { $in: variantIds } }] });
  await ProductVariant.deleteMany({ product: id });
  await Product.findByIdAndDelete(id);

  await logAudit({
    user: req.user,
    action: 'delete_product',
    module: 'products',
    entityId: id,
    entityRef: product.perfumeCode,
    description: `Deleted fragrance product ${product.name}`,
    req,
  });

  res.json({ success: true, message: 'Product and variants deleted successfully' });
});
