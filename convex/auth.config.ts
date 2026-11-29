export default {
  providers: [
    {
      domain: process.env.CONVEX_SITE_URL,
      applicationID: "convex",
    },
    {
      provider: "google",
      applicationID: process.env.AUTH_GOOGLE_ID ?? "",
    },
  ],
};
