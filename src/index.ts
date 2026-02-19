// @ts-nocheck
import type { Core } from '@strapi/strapi';

const seedInitialData = async (strapi: Core.Strapi) => {
  const settings = await strapi.entityService.findMany('api::store-setting.store-setting', { limit: 1 });
  const hasSettings = Array.isArray(settings) ? settings.length > 0 : Boolean(settings);
  if (!hasSettings) {
    await strapi.entityService.create('api::store-setting.store-setting', {
      data: {
        storeName: 'GR Boutique Conceito',
        whatsappNumber: '5511999999999',
        freeShippingMinCents: 39900,
        defaultSeoTitle: 'GR Boutique Conceito',
        defaultSeoDescription: 'Moda feminina com elegância e autenticidade.',
        socialLinks: {
          instagram: 'https://instagram.com/grboutiqueconceito',
        },
      },
    });
  }

  const categories = await strapi.entityService.findMany('api::category.category', {
    filters: { slug: 'novidades' },
    limit: 1,
  });

  const categoriesList = Array.isArray(categories) ? categories : [];
  let categoryId = (categoriesList as any[])[0]?.id;
  if (!categoryId) {
    const createdCategory = await strapi.entityService.create('api::category.category', {
      data: {
        name: 'Novidades',
        slug: 'novidades',
        isActive: true,
        sortOrder: 1,
      },
    });

    categoryId = (createdCategory as any).id;
  }

  const products = await strapi.entityService.findMany('api::product.product', {
    filters: { slug: 'camisaria-maya' },
    limit: 1,
  });

  const productsList = Array.isArray(products) ? products : [];
  let productId = (productsList as any[])[0]?.id;
  if (!productId && categoryId) {
    const createdProduct = await strapi.entityService.create('api::product.product', {
      data: {
        name: 'Camisaria Maya',
        slug: 'camisaria-maya',
        sku: 'GR-CAM-MAYA-001',
        shortDescription: 'Camisaria elegante para looks versáteis.',
        category: categoryId,
        price: 120,
        pixPrice: 114,
        isActive: true,
        isFeatured: true,
        tags: ['camisaria', 'novidades'],
      },
    });

    productId = (createdProduct as any).id;
  }

  if (productId) {
    const variants = await strapi.entityService.findMany('api::product-variant.product-variant', {
      filters: {
        skuVariant: 'GR-CAM-MAYA-001-M-BR',
      },
      limit: 1,
    });

    const variantsList = Array.isArray(variants) ? variants : [];
    if (!variantsList.length) {
      await strapi.entityService.create('api::product-variant.product-variant', {
        data: {
          product: productId,
          colorName: 'Branco',
          colorHex: '#FFFFFF',
          size: 'M',
          stock: 20,
          skuVariant: 'GR-CAM-MAYA-001-M-BR',
          isActive: true,
        },
      });
    }
  }
};

export default {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register(/* { strapi }: { strapi: Core.Strapi } */) {},

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }: { strapi: Core.Strapi }) {
    await seedInitialData(strapi);
  },
};
