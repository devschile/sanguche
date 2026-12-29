(function () {
  try {
    var t = localStorage.getItem('sanguche:theme');
    if (t === 'dark') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', 'light');
    }
  } catch (e) {
    // Ignore storage access errors in restricted browsing modes.
  }
})();
