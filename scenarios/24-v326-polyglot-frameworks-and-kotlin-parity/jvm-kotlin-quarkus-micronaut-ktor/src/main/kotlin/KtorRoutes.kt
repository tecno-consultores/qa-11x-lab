import io.ktor.server.routing.get
import io.ktor.server.routing.route
import io.ktor.server.routing.routing

fun configureRoutes() {
  routing {
    route("/api/ktor") {
      get("/users") {}
    }
  }
}
