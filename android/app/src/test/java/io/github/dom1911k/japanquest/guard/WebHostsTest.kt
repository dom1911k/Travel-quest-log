package io.github.dom1911k.japanquest.guard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WebHostsTest {
    private val domains = setOf("jpdb.io")

    @Test
    fun readsTheHostFromChromesToolbar() {
        assertEquals("jpdb.io", WebHosts.hostOf("jpdb.io"))
        assertEquals("jpdb.io", WebHosts.hostOf("https://www.jpdb.io/review#a"))
        assertEquals("accounts.google.com", WebHosts.hostOf("accounts.google.com/o/oauth2"))
        assertNull(WebHosts.hostOf(""))
        assertNull(WebHosts.hostOf("Loading…"))
    }

    @Test
    fun allowsTheSitesAndGoogleSignInOnly() {
        assertTrue(WebHosts.allowed("jpdb.io", domains))
        assertTrue(WebHosts.allowed("cdn.jpdb.io", domains))
        assertTrue(WebHosts.allowed("accounts.google.com", domains))
        assertTrue(WebHosts.allowed("accounts.google.de", domains))
        assertFalse(WebHosts.allowed("google.com", domains))
        assertFalse(WebHosts.allowed("www.youtube.com", domains))
        assertFalse(WebHosts.allowed("notjpdb.io", domains))
        assertFalse(WebHosts.allowed("jpdb.io.evil.com", domains))
    }
}
