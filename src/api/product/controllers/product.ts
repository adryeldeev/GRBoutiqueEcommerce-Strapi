// @ts-nocheck
import { factories } from '@strapi/strapi';

export default factories.createCoreController('api::product.product', ({ strapi }) => ({
  async findBySlug(ctx) {
    const { slug } = ctx.params;

    if (!slug) {
      return ctx.badRequest('slug is required');
    }

    const products = await strapi.documents('api::product.product').findMany({
      filters: { slug, isActive: true },
      status: 'published',
      populate: ['images', 'category', 'variants'],
      limit: 1,
    });

    if (!products.length) {
      return ctx.notFound('Product not found');
    }

    ctx.body = { data: products[0] };
  },
}));
