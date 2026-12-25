class CustomerRoutesSpec {
  fun verifiesRoutes() {
    val _ = CustomerDto("1", "Acme")
    configureRoutes()
  }
}
