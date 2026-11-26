/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-27418b2a'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "3bf515f7bd9c22f50078c93e8379931c"
  }, {
    "url": "pwa-512x512.png",
    "revision": "fdb98fd90a03026d09e8a59a9915cd24"
  }, {
    "url": "pwa-192x192.png",
    "revision": "ca4a96ab3b1cfc1bffee76e1cb0209f5"
  }, {
    "url": "index.html",
    "revision": "f7d3447f7f89de63dac056f359c1a26a"
  }, {
    "url": "icon.svg",
    "revision": "8ed07fd3ea5343122f948af62ccdc33a"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "8742b579fe78313c57661718c3877e1a"
  }, {
    "url": "assets/transformers.web-u6uSz_fG.js",
    "revision": null
  }, {
    "url": "assets/index-D2uBF6T_.js",
    "revision": null
  }, {
    "url": "assets/index-B3Fsnte8.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "8742b579fe78313c57661718c3877e1a"
  }, {
    "url": "icon.svg",
    "revision": "8ed07fd3ea5343122f948af62ccdc33a"
  }, {
    "url": "pwa-192x192.png",
    "revision": "ca4a96ab3b1cfc1bffee76e1cb0209f5"
  }, {
    "url": "pwa-512x512.png",
    "revision": "fdb98fd90a03026d09e8a59a9915cd24"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "3bf515f7bd9c22f50078c93e8379931c"
  }, {
    "url": "manifest.webmanifest",
    "revision": "afa1dedf455c8b5a2844a7ca89813bf1"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//]
  }));
  workbox.registerRoute(/\/api\/(ai|agent|mcp|workspace|telegram|sync)\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/\/api\/context\/.*/i, new workbox.NetworkFirst({
    "cacheName": "mitastock-context-cache",
    "networkTimeoutSeconds": 4,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 16,
      maxAgeSeconds: 1800
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 2592000
    })]
  }), 'GET');

}));
