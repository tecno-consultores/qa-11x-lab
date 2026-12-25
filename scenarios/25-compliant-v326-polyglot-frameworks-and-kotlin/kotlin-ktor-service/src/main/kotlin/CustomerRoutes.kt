import io.ktor.server.routing.get
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import org.jetbrains.exposed.dao.id.IntIdTable

object Customers : IntIdTable("customers")

data class CustomerDto(val id: String, val name: String)

fun configureRoutes() {
  routing {
    route("/api/ktor") {
      get("/customers") {}
    }
  }
}
