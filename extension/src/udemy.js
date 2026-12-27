// Udemy'nin ders sayfasından ve ders API'sinden altyazı listesini bulma.
(() => {
  const UTA = (globalThis.UTA ??= {});

  UTA.parseLectureUrl = (url) => {
    const match = new URL(url).pathname.match(/^\/course\/([^/]+)\/learn\/(?:.*\/)?lecture\/(\d+)/);
    return match ? { slug: match[1], lectureId: match[2] } : null;
  };

  // Kurs numarası için adaylar: sayfanın kendi verisi, sonra sayfanın yaptığı API istekleri.
  UTA.findCourseIds = (html, resourceUrls) => {
    const ids = new Set();
    const inPage =
      html.match(/(?:&quot;|")courseId\\?(?:&quot;|")\s*:\s*(\d+)/) ?? html.match(/data-(?:clp-)?course-id="(\d+)"/);
    if (inPage) ids.add(inPage[1]);
    for (const url of resourceUrls) {
      const match = url.match(/\/subscribed-courses\/(\d+)\//);
      if (match) ids.add(match[1]);
    }
    return [...ids];
  };

  UTA.fetchCaptions = async ({ slug, lectureId }, courseIds, fetchImpl) => {
    const getJson = async (path) => {
      const response = await fetchImpl(path, {
        credentials: 'include',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!response.ok) throw new Error(`Udemy altyazı listesini vermedi (${response.status}).`);
      return response.json();
    };
    const fromCourse = async (courseId) => {
      const query = 'fields[lecture]=asset&fields[asset]=asset_type,captions';
      const lecture = await getJson(
        `/api-2.0/users/me/subscribed-courses/${courseId}/lectures/${lectureId}/?${query}`,
      );
      return lecture.asset?.captions ?? [];
    };

    let lastError;
    for (const courseId of courseIds) {
      try {
        return await fromCourse(courseId);
      } catch (error) {
        lastError = error;
      }
    }
    try {
      const { id } = await getJson(`/api-2.0/courses/${slug}/?fields[course]=id`);
      if (!courseIds.includes(String(id))) return await fromCourse(id);
    } catch (error) {
      lastError ??= error;
    }
    throw lastError;
  };

  const isLanguage = (caption, code, label) => {
    const locale = caption.locale_id ?? caption.language ?? caption.locale?.locale ?? caption.locale;
    return typeof locale === 'string' && locale
      ? locale.toLowerCase().split(/[_-]/)[0] === code
      : label.test(caption.video_label ?? caption.videoLabel ?? caption.title ?? '');
  };

  const isAutomatic = (caption) => /^auto/i.test(caption.source ?? '');

  UTA.chooseCaption = (captions) => {
    const usable = (captions ?? []).filter((caption) => caption?.url);
    if (usable.some((caption) => isLanguage(caption, 'tr', /^(turkish|türkçe)/i))) return { status: 'has-turkish' };
    const english = usable.filter((caption) => isLanguage(caption, 'en', /^(english|ingilizce|İngilizce)/i));
    if (!english.length) return { status: 'no-english' };
    return { status: 'ok', caption: english.find((caption) => !isAutomatic(caption)) ?? english[0] };
  };
})();
