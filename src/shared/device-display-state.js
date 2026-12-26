function deviceDisplayState(value) {
  return value === 'ON' || value === 'OFF' || value === 'UNKNOWN' ? value : null;
}
module.exports = { deviceDisplayState };
