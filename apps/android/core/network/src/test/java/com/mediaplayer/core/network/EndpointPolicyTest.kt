package com.mediaplayer.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class EndpointPolicyTest {
  @Test
  fun acceptsHttps() {
    assertEquals("api.example.com", EndpointPolicy.requireAllowed("https://api.example.com").host)
  }

  @Test
  fun rejectsCredentialsInUrl() {
    assertThrows(IllegalArgumentException::class.java) {
      EndpointPolicy.requireAllowed("https://user:pass@api.example.com")
    }
  }

  @Test
  fun allowsHttpOnlyForLocalDevelopment() {
    assertEquals("10.0.2.2", EndpointPolicy.requireAllowed("http://10.0.2.2:3001", true).host)
    assertThrows(IllegalArgumentException::class.java) {
      EndpointPolicy.requireAllowed("http://api.example.com", true)
    }
  }
}
