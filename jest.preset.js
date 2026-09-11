const nxPreset = require('@nx/jest/preset').default;

module.exports = {
  ...nxPreset,
  // These are Node/NestJS backend projects, not browser code.
  testEnvironment: 'node',
};
