plugins {
  kotlin("jvm") version "2.1.0"
  id("io.gitlab.arturbosch.detekt") version "1.23.7"
  jacoco
}
dependencies {
  implementation("io.ktor:ktor-server-core:3.0.0")
  implementation("io.ktor:ktor-server-openapi:3.0.0")
  testImplementation("org.junit.jupiter:junit-jupiter:5.11.4")
}
kotlin {
  compilerOptions {
    allWarningsAsErrors.set(true)
  }
}
tasks.jacocoTestCoverageVerification {
  violationRules {
    rule {
      limit {
        minimum = "0.95".toBigDecimal()
      }
    }
  }
}
