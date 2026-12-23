const db = require("../data/db");

const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (email, passwordHash)
  VALUES (?, ?)
`);
const getUserByEmailStatement = db.prepare(`
  SELECT id, email, passwordHash, createdAt
  FROM users
  WHERE email = ?
`);

function createUser(email, passwordHash) {
  const result = insertUser.run(email, passwordHash);
  return result.changes > 0;
}

function getUserByEmail(email) {
  return getUserByEmailStatement.get(email);
}

module.exports = { createUser, getUserByEmail };
