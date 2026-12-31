// The backend's public address. Passes every request through the tunnel to the server at home.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const inside = new Request(`http://api${url.pathname}${url.search}`, request);
    // Replaced, not added to: login limits count per visitor, and visitors can send any header.
    inside.headers.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') ?? '');
    inside.headers.set('X-Forwarded-Proto', 'https');
    try {
      return await env.API.fetch(inside);
    } catch (error) {
      console.error(error);
      return Response.json({ statusCode: 503, message: 'The service cannot be reached right now.' }, { status: 503 });
    }
  },
};
