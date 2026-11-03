const authConfig = {
  providers: [
    {
      // Issuer URL of the Clerk "convex" JWT template, e.g. https://xxx.clerk.accounts.dev
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};

export default authConfig;
