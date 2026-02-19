// @ts-nocheck
import { factories } from '@strapi/strapi';

export default factories.createCoreController('api::category.category', ({ strapi }) => ({
	async productsBySlug(ctx) {
		const { slug } = ctx.params;

		if (!slug) {
			return ctx.badRequest('slug is required');
		}

		const categories = await strapi.documents('api::category.category').findMany({
			filters: { slug, isActive: true },
			status: 'published',
			limit: 1,
		});

		if (!categories.length) {
			return ctx.notFound('Category not found');
		}

		const products = await strapi.documents('api::product.product').findMany({
			filters: {
				category: { slug },
				isActive: true,
			},
			status: 'published',
			populate: ['images', 'category', 'variants'],
			sort: { createdAt: 'desc' },
		});

		ctx.body = { data: products };
	},
}));
