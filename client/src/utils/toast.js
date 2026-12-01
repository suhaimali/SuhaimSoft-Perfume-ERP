import { toast as rtToast } from 'react-toastify';

function buildOptions(msg, opts) {
  const options = opts && typeof opts === 'object' ? { ...opts } : {};
  if (!options.toastId && typeof msg === 'string' && msg.trim()) {
    options.toastId = msg;
  }
  return options;
}

export const toast = {
  success: (msg, opts) => rtToast.success(msg ?? '', buildOptions(msg, opts)),
  error: (msg, opts) => rtToast.error(msg ?? '', buildOptions(msg, opts)),
  info: (msg, opts) => rtToast.info(msg ?? '', buildOptions(msg, opts)),
  warning: (msg, opts) => rtToast.warn(msg ?? '', buildOptions(msg, opts)),
  warn: (msg, opts) => rtToast.warn(msg ?? '', buildOptions(msg, opts)),
  message: (msg, opts) => rtToast(msg ?? '', buildOptions(msg, opts)),
  dismiss: (id) => rtToast.dismiss(id),
};

export default toast;
