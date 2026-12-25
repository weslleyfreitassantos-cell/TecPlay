function deviceDisplayState(value) {
  return value === 'ON' || value === 'OFF' ? value : null;
}
module.exports = { deviceDisplayState };
