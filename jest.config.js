module.exports = {
  preset: '@react-native/jest-preset',
  // App unit tests live in __tests__/. tests/rules.test.js needs the Firestore emulator and has its own config
  // (tests/jest.rules.config.js), so it is excluded from the default run.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/tests/', '<rootDir>/editor-web/'],
};
