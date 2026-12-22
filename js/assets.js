(function (root) {
  'use strict';

  // Cargador de imágenes (SVG de assets/). Nunca lanza: si una imagen falla,
  // `get` devuelve null y el juego sigue (la física no depende del arte).
  //   ImageCtor: constructor de Image (o undefined fuera del navegador).
  //   manifest:  { nombre: 'ruta/relativa.svg' }.
  //   onUpdate:  se llama cada vez que una imagen termina de cargar (ok o error).
  function createAssets(ImageCtor, manifest, onUpdate) {
    var images = {};   // nombre -> imagen cargada correctamente
    var failed = {};   // nombre -> true
    var pending = 0;
    var names = Object.keys(manifest || {});

    function settle() {
      pending -= 1;
      if (onUpdate) {
        try { onUpdate(); } catch (e) { /* el arte nunca rompe el juego */ }
      }
    }

    names.forEach(function (name) {
      if (!ImageCtor) { failed[name] = true; return; }
      try {
        var img = new ImageCtor();
        pending += 1;
        img.onload = function () { images[name] = img; settle(); };
        img.onerror = function () { failed[name] = true; settle(); };
        img.src = manifest[name];
      } catch (e) {
        failed[name] = true;
      }
    });

    return {
      // Imagen lista para dibujar, o null si no existe, aún no cargó o falló.
      get: function (name) { return images[name] || null; },
      // Cantidad de imágenes cargadas (sirve para invalidar caches de dibujo).
      loadedCount: function () { return Object.keys(images).length; },
      failedCount: function () { return Object.keys(failed).length; },
      pendingCount: function () { return pending; },
      names: names
    };
  }

  var api = { createAssets: createAssets };

  root.Pinball = root.Pinball || {};
  Object.keys(api).forEach(function (k) { root.Pinball[k] = api[k]; });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
