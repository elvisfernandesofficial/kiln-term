(function () {
  var REPO = 'elvisfernandesofficial/kiln-term';
  var RELEASES = 'https://github.com/' + REPO + '/releases';
  var ua = navigator.userAgent || '';
  var plat = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  var os = /Win/i.test(plat + ua) ? 'windows'
    : /Mac/i.test(plat) && !/iPhone|iPad/i.test(ua) ? 'mac'
    : /Linux|X11/i.test(plat + ua) && !/Android/i.test(ua) ? 'linux' : 'other';
  var LABEL = { windows: 'Windows', mac: 'macOS', linux: 'Linux', other: '' };
  var $ = function (id) { return document.getElementById(id); };

  function kind(name) {
    if (/SHA256SUMS/.test(name) || /\.app\.tar\.gz$/.test(name)) return null;
    if (/\.msi$/.test(name)) return { os: 'windows', label: 'Windows (.msi)', rank: 2 };
    if (/\.exe$/.test(name)) return { os: 'windows', label: 'Windows installer (.exe)', rank: 1 };
    if (/aarch64\.dmg$/.test(name)) return { os: 'mac', label: 'macOS, Apple silicon (.dmg)', rank: 1, arm: true };
    if (/\.dmg$/.test(name)) return { os: 'mac', label: 'macOS, Intel (.dmg)', rank: 2 };
    if (/\.AppImage$/.test(name)) return { os: 'linux', label: 'Linux (.AppImage)', rank: 1 };
    if (/\.deb$/.test(name)) return { os: 'linux', label: 'Linux (.deb)', rank: 2 };
    if (/\.rpm$/.test(name)) return { os: 'linux', label: 'Linux (.rpm)', rank: 3 };
    return null;
  }
  function mb(n) { return (n / 1048576).toFixed(1) + ' MB'; }

  if (os !== 'other') {
    var t = 'Download for ' + LABEL[os];
    $('hero-dl').textContent = t;
    $('dl-main').textContent = t;
    $('dl-lead').textContent = 'We detected ' + LABEL[os] + '. Other systems are listed below once the list loads.';
  }

  fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (rel) {
      var items = (rel.assets || []).map(function (a) {
        var k = kind(a.name);
        return k && { a: a, k: k };
      }).filter(Boolean);
      if (!items.length) throw new Error('no assets');
      items.sort(function (x, y) { return x.k.os === y.k.os ? x.k.rank - y.k.rank : 0; });
      var mine = items.filter(function (i) { return i.k.os === os; });
      var best = mine[0];
      if (os === 'mac') {
        // Apple silicon or Intel: browsers do not tell us reliably, so link the Apple silicon build
        // and keep the Intel one in the table.
        best = mine.filter(function (i) { return i.k.arm; })[0] || mine[0];
      }
      if (best) {
        $('dl-main').href = best.a.browser_download_url;
        $('hero-dl').href = best.a.browser_download_url;
        $('dl-meta').textContent = rel.tag_name + ' · ' + best.a.name + ' · ' + mb(best.a.size) +
          (os === 'mac' ? ' · Intel Mac? Pick the Intel .dmg below.' : '');
      } else {
        $('dl-meta').textContent = 'Latest version: ' + rel.tag_name;
      }
      var sums = (rel.assets || []).filter(function (a) { return a.name === 'SHA256SUMS'; })[0];
      var tb = $('dl-table').tBodies[0];
      items.forEach(function (i) {
        var tr = tb.insertRow();
        tr.insertCell().textContent = i.k.label;
        var c = tr.insertCell();
        var link = document.createElement('a');
        link.href = i.a.browser_download_url;
        link.textContent = i.a.name;
        c.appendChild(link);
        tr.insertCell().textContent = mb(i.a.size);
      });
      if (sums) {
        var tr = tb.insertRow();
        tr.insertCell().textContent = 'Checksums';
        var c2 = tr.insertCell();
        var l2 = document.createElement('a');
        l2.href = sums.browser_download_url;
        l2.textContent = 'SHA256SUMS';
        c2.appendChild(l2);
        tr.insertCell().textContent = '';
      }
      $('dl-table').hidden = false;
    })
    .catch(function () {
      // Fallback (offline, rate-limited, or no published release): the Releases page always works.
      $('dl-main').href = RELEASES + '/latest';
      $('hero-dl').href = RELEASES + '/latest';
      $('dl-meta').textContent = 'Could not load the file list. The button opens the latest release on GitHub.';
    });
})();

// Respect reduced motion: show the still poster instead of a looping video.
(function(){var v=document.querySelector('.demo video');if(v&&window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches){v.removeAttribute('autoplay');v.pause();v.controls=true;}})();
