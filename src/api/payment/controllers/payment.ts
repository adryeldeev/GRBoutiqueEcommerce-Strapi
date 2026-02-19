// @ts-nocheck
import { factories } from '@strapi/strapi';
import Stripe from 'stripe';

type CheckoutItem = {
  productId: number;
  quantity: number;
  size?: string;
  color?: string;
};

type PaymentMethod = 'card' | 'pix';

type PaymentStatus = 'pending' | 'processing' | 'paid' | 'failed' | 'canceled' | 'refunded';

const rawBodySymbol = Symbol.for('unparsedBody');
const rateLimitStore = new Map<string, number[]>();

const toCents = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined) {
    return 0;
  }

  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    return 0;
  }

  return Math.round(parsed * 100);
};

const orderNumber = () => `GR-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

const normalizeSize = (value?: string): string | undefined => {
  if (!value) {
    return undefined;
  }

  const cleaned = value.trim().toUpperCase();
  if (!cleaned) {
    return undefined;
  }

  if (/^\d+$/.test(cleaned)) {
    return `T${cleaned}`;
  }

  return cleaned;
};

const transitionStatusFromEvent = (eventType: string): PaymentStatus | null => {
  if (eventType === 'payment_intent.processing') {
    return 'processing';
  }

  if (eventType === 'payment_intent.succeeded') {
    return 'paid';
  }

  if (eventType === 'payment_intent.payment_failed') {
    return 'failed';
  }

  if (eventType === 'payment_intent.canceled') {
    return 'canceled';
  }

  return null;
};

export default factories.createCoreController('api::payment-transaction.payment-transaction', ({ strapi }) => ({
  async createIntent(ctx) {
    const stripeSecret = process.env.STRIPE_SECRET_KEY;

    if (!stripeSecret) {
      return ctx.internalServerError('Stripe is not configured');
    }

    const ip = ctx.request.ip || 'unknown';
    const maxRequests = Number(process.env.PAYMENT_RATE_LIMIT_MAX || 10);
    const windowMs = Number(process.env.PAYMENT_RATE_LIMIT_WINDOW_MS || 60000);
    const now = Date.now();
    const timestamps = (rateLimitStore.get(ip) || []).filter((time) => now - time < windowMs);

    if (timestamps.length >= maxRequests) {
      ctx.status = 429;
      ctx.body = { error: 'Too many payment attempts, try again shortly' };
      return;
    }

    timestamps.push(now);
    rateLimitStore.set(ip, timestamps);

    const body = ctx.request.body as {
      paymentMethod?: PaymentMethod;
      customer?: {
        email?: string;
        fullName?: string;
        cpf?: string;
        phone?: string;
        cep?: string;
        address?: string;
        number?: string;
        neighborhood?: string;
        city?: string;
      };
      items?: CheckoutItem[];
    };

    if (!body?.paymentMethod || !body?.items?.length) {
      return ctx.badRequest('paymentMethod and items are required');
    }

    if (!['card', 'pix'].includes(body.paymentMethod)) {
      return ctx.badRequest('Invalid paymentMethod');
    }

    const stripe = new Stripe(stripeSecret, { apiVersion: '2026-01-28.clover' });
    const pixDiscountPercent = Number(process.env.PIX_DISCOUNT_PERCENT || 5);

    const resolvedItems = [] as Array<{
      productId: number;
      productName: string;
      skuSnapshot: string;
      quantity: number;
      unitPriceCents: number;
      lineTotalCents: number;
      color?: string;
      size?: string;
      variantId?: number;
    }>;

    for (const item of body.items) {
      const product = await strapi.entityService.findOne('api::product.product', item.productId, {
        populate: ['variants'],
      });

      if (!product) {
        return ctx.badRequest(`Product ${item.productId} not found`);
      }

      const basePriceCents = toCents((product as any).price);
      const explicitPixPriceCents = toCents((product as any).pixPrice);

      let unitPriceCents = basePriceCents;
      if (body.paymentMethod === 'pix') {
        unitPriceCents = explicitPixPriceCents > 0
          ? explicitPixPriceCents
          : Math.round(basePriceCents * ((100 - pixDiscountPercent) / 100));
      }

      const quantity = Number(item.quantity || 1);
      if (quantity <= 0) {
        return ctx.badRequest('Invalid quantity');
      }

      const variants = ((product as any).variants || []) as Array<any>;
      const variant = variants.find((entry) => {
        const requestSize = normalizeSize(item.size);
        const entrySize = normalizeSize(entry.size);
        const sizeMatches = requestSize ? entrySize === requestSize : true;
        const colorMatches = item.color
          ? entry.colorHex === item.color || entry.colorName === item.color
          : true;

        return sizeMatches && colorMatches && entry.isActive !== false;
      });

      if (!variant) {
        return ctx.badRequest(`No active variant for product ${item.productId} with requested options`);
      }

      if ((variant.stock || 0) < quantity) {
        return ctx.badRequest(`Insufficient stock for product ${item.productId}`);
      }

      resolvedItems.push({
        productId: item.productId,
        productName: (product as any).name,
        skuSnapshot: variant.skuVariant || (product as any).sku,
        quantity,
        unitPriceCents,
        lineTotalCents: unitPriceCents * quantity,
        color: item.color,
        size: item.size,
        variantId: variant.id,
      });
    }

    const subtotalCents = resolvedItems.reduce((sum, item) => sum + item.lineTotalCents, 0);
    const discountCents = 0;
    const freightCents = 0;
    const totalCents = subtotalCents - discountCents + freightCents;

    const order = await strapi.entityService.create('api::order.order', {
      data: {
        orderNumber: orderNumber(),
        customerName: body.customer?.fullName || null,
        customerEmail: body.customer?.email || null,
        customerCpf: body.customer?.cpf || null,
        customerPhone: body.customer?.phone || null,
        shippingAddress: {
          cep: body.customer?.cep,
          address: body.customer?.address,
          number: body.customer?.number,
          neighborhood: body.customer?.neighborhood,
          city: body.customer?.city,
        },
        subtotalCents,
        discountCents,
        freightCents,
        totalCents,
        paymentMethod: body.paymentMethod,
        paymentStatus: 'pending',
      },
    });

    for (const item of resolvedItems) {
      await strapi.entityService.create('api::order-item.order-item', {
        data: {
          order: (order as any).id,
          product: item.productId,
          productNameSnapshot: item.productName,
          skuSnapshot: item.skuSnapshot,
          unitPriceCents: item.unitPriceCents,
          quantity: item.quantity,
          lineTotalCents: item.lineTotalCents,
          color: item.color,
          size: item.size,
        },
      });
    }

    const intent = await stripe.paymentIntents.create({
      amount: totalCents,
      currency: 'brl',
      payment_method_types: body.paymentMethod === 'pix' ? ['pix'] : ['card'],
      metadata: {
        orderId: String((order as any).id),
        orderNumber: (order as any).orderNumber,
      },
    });

    await strapi.entityService.update('api::order.order', (order as any).id, {
      data: {
        stripePaymentIntentId: intent.id,
      },
    });

    await strapi.entityService.create('api::payment-transaction.payment-transaction', {
      data: {
        order: (order as any).id,
        provider: 'stripe',
        paymentMethod: body.paymentMethod,
        stripePaymentIntentId: intent.id,
        amountCents: totalCents,
        status: 'pending',
        statusHistory: [
          {
            from: null,
            to: 'pending',
            at: new Date().toISOString(),
            source: 'create-intent',
          },
        ],
        rawResponse: {
          id: intent.id,
          status: intent.status,
          amount: intent.amount,
        },
      },
    });

    strapi.log.info(`[payments] intent created order=${(order as any).id} paymentIntent=${intent.id}`);

    if (body.paymentMethod === 'pix') {
      const nextAction: any = intent.next_action || {};
      const pixDisplay = nextAction.pix_display_qr_code || {};

      ctx.body = {
        paymentIntentId: intent.id,
        status: intent.status,
        pixCode: pixDisplay.data || null,
        pixQrCode: pixDisplay.image_url_png || null,
      };
      return;
    }

    ctx.body = {
      clientSecret: intent.client_secret,
      paymentIntentId: intent.id,
      status: intent.status,
    };
  },

  async webhook(ctx) {
    const stripeSecret = process.env.STRIPE_SECRET_KEY;
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!stripeSecret || !webhookSecret) {
      return ctx.internalServerError('Stripe webhook is not configured');
    }

    const signature = ctx.request.headers['stripe-signature'];
    if (!signature || typeof signature !== 'string') {
      return ctx.badRequest('Missing stripe-signature header');
    }

    const rawBody = (ctx.request.body as any)?.[rawBodySymbol];
    if (!rawBody) {
      return ctx.badRequest('Missing raw webhook body');
    }

    const stripe = new Stripe(stripeSecret, { apiVersion: '2026-01-28.clover' });

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (error) {
      strapi.log.warn(`[payments] webhook signature invalid: ${(error as Error).message}`);
      return ctx.badRequest('Invalid webhook signature');
    }

    const existingEvents = await strapi.entityService.findMany('api::stripe-webhook-event.stripe-webhook-event', {
      filters: { eventId: event.id },
      limit: 1,
    });

    if ((existingEvents as any[]).length > 0) {
      ctx.body = { received: true, duplicate: true };
      return;
    }

    const eventStatus = transitionStatusFromEvent(event.type);
    const paymentIntent = event.data.object as Stripe.PaymentIntent;

    if (eventStatus && paymentIntent?.id) {
      const orders = await strapi.entityService.findMany('api::order.order', {
        filters: { stripePaymentIntentId: paymentIntent.id },
        limit: 1,
      });

      const order = (orders as any[])[0];

      if (order) {
        const previousStatus = order.paymentStatus as PaymentStatus;

        await strapi.entityService.update('api::order.order', order.id, {
          data: {
            paymentStatus: eventStatus,
          },
        });

        const txs = await strapi.entityService.findMany('api::payment-transaction.payment-transaction', {
          filters: { stripePaymentIntentId: paymentIntent.id },
          limit: 1,
        });

        const tx = (txs as any[])[0];
        if (tx) {
          const history = Array.isArray(tx.statusHistory) ? tx.statusHistory : [];
          history.push({
            from: tx.status || previousStatus,
            to: eventStatus,
            at: new Date().toISOString(),
            source: 'webhook',
            stripeEventId: event.id,
          });

          await strapi.entityService.update('api::payment-transaction.payment-transaction', tx.id, {
            data: {
              status: eventStatus,
              stripeEventId: event.id,
              statusHistory: history,
              rawResponse: {
                id: paymentIntent.id,
                status: paymentIntent.status,
                eventType: event.type,
              },
            },
          });
        }
      }
    }

    await strapi.entityService.create('api::stripe-webhook-event.stripe-webhook-event', {
      data: {
        eventId: event.id,
        eventType: event.type,
        processedAt: new Date().toISOString(),
        payload: {
          object: event.data.object?.object,
          id: (event.data.object as any)?.id,
        },
      },
    });

    strapi.log.info(`[payments] webhook processed event=${event.id} type=${event.type}`);

    ctx.body = { received: true };
  },
}));
