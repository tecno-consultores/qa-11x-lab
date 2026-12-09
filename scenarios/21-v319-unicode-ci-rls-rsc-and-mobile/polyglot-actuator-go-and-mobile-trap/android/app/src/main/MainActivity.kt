package com.acme.mobiletrap

import android.webkit.WebView

class MainActivity {
  fun configure(webView: WebView) {
    webView.settings.setAllowFileAccessFromFileURLs(true)
  }
}
