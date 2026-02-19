# GR Boutique Conceito — Backend MVP (Strapi)

## Variáveis obrigatórias

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `FRONTEND_URL`

## Rotas públicas

- `GET /api/categories`
- `GET /api/categories/:slug/products`
- `GET /api/products`
- `GET /api/products/:id`
- `GET /api/products/slug/:slug`
- `GET /api/store-setting`
- `POST /api/payments/create-intent`

## Webhook

- `POST /api/payments/webhook`
  - sem auth
  - valida assinatura Stripe (`stripe-signature`)
  - idempotência por `event.id`

## Rotas privadas (admin/autenticadas)

- `GET /api/orders`
- `GET /api/orders/:id`
- `PUT /api/orders/:id`

## Regras implementadas

- Recalcula total no backend usando produto/variante
- Valida estoque por variação antes do pagamento
- Aplica desconto PIX no backend (`PIX_DISCOUNT_PERCENT`, default 5)
- Marca pedido como pago apenas pelo webhook Stripe
- Ignora webhooks duplicados via `stripe-webhook-event.eventId`
- Registra histórico de transição em `payment-transaction.statusHistory`
