export default {
  routes: [
    {
      method: 'GET',
      path: '/categories/:slug/products',
      handler: 'category.productsBySlug',
      config: {
        auth: false,
      },
    },
  ],
};
