export default {
  providers: [
    {
      domain: process.env.CONVEX_SITE_URL,
      applicationID: "convex",
    },
    ...(process.env.AUTH_GOOGLE_ID
      ? [
          {
            provider: "google",
            applicationID: process.env.AUTH_GOOGLE_ID,
          },
        ]
      : []),
  ],
};
