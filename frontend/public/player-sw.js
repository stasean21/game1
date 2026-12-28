// Never serve cached game data or queue an answer offline.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.mode !== "navigate" ||
    url.origin !== self.location.origin ||
    !/^\/player(\/|$)/.test(url.pathname)
  )
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Своя игра</title><body style="font:18px system-ui;text-align:center;padding:20vh 20px"><h1>Нет связи</h1><p>Проверьте интернет и вернитесь к игре.</p><button style="font:inherit;padding:14px" onclick="location.reload()">Подключиться снова</button><script>
            async function reconnect() {
              try {
                const response = await fetch(location.href, { method: "HEAD", cache: "no-store" });
                if (response.ok) location.reload();
              } catch {}
            }
            window.ononline = reconnect;
            setInterval(reconnect, 3000);
          </script></body></html>`,
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});
