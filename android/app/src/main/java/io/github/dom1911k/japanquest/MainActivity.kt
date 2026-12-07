package io.github.dom1911k.japanquest

import android.content.pm.ActivityInfo
import android.os.Bundle
import com.getcapacitor.BridgeActivity
import io.github.dom1911k.japanquest.guard.GuardPlugin

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(GuardPlugin::class.java)
        registerPlugin(UpdaterPlugin::class.java)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        super.onCreate(savedInstanceState)
    }
}
