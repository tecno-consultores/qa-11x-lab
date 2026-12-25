fun unsafeLookup(stmt: java.sql.Statement, userId: String) {
  stmt.executeQuery("SELECT * FROM ghost_orders WHERE user_id = $userId")
}
