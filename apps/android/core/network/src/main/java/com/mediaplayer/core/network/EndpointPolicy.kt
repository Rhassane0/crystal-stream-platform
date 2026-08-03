package com.mediaplayer.core.network

import java.net.URI

object EndpointPolicy {
  private val localHosts = setOf("127.0.0.1", "localhost", "10.0.2.2")

  fun requireAllowed(url: String, allowLocalHttp: Boolean = false): URI {
    val uri = runCatching { URI(url) }
      .getOrElse { throw IllegalArgumentException("Invalid server URL", it) }
    val scheme = uri.scheme?.lowercase()
    val host = uri.host?.lowercase()

    require(host != null && uri.userInfo == null) { "Server URL must contain a host and no embedded credentials" }
    require(scheme == "https" || (allowLocalHttp && scheme == "http" && host in localHosts)) {
      "A secure HTTPS server URL is required"
    }
    return uri
  }
}
