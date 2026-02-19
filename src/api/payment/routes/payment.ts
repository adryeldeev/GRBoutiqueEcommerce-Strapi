export default {
  routes: [
    {
      method: 'POST',
      path: '/payments/create-intent',
      handler: 'payment.createIntent',
      config: {
        auth: false,
      },
    },
    {
      method: 'POST',
      path: '/payments/webhook',
      handler: 'payment.webhook',
      config: {
        auth: false,
      },
    },
  ],
};
