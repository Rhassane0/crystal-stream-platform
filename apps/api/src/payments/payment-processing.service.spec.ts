import { PaymentProcessingService } from './payment-processing.service';

describe('PaymentProcessingService', () => {
  const payment = {
    eventId: 'evt_test',
    eventType: 'checkout.session.completed' as const,
    orderId: '00000000-0000-4000-8000-000000000001',
    paymentId: 'pi_test',
    amountMinor: 9900,
    currency: 'MAD',
  };

  it('records a matching payment and fulfills its customer order', async () => {
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              id: payment.orderId,
              user_id: 'customer-1',
              amount_minor: '9900',
              currency: 'MAD',
              status: 'awaiting_payment',
            },
          ],
        })
        .mockResolvedValue({ rows: [] }),
    };
    const database = {
      withTransaction: jest.fn(
        (operation: (value: typeof client) => Promise<unknown>) =>
          operation(client),
      ),
    };
    const fulfillment = {
      fulfillPaidOrder: jest.fn().mockResolvedValue({
        subscriptionId: 'subscription-1',
        startsAt: new Date('2026-08-21T00:00:00Z'),
        endsAt: new Date('2026-08-22T00:00:00Z'),
        redemptionCode: 'redacted-from-controller',
      }),
    };
    const panelProvisioning = { provisionPaidOrder: jest.fn() };
    const service = new PaymentProcessingService(
      database as never,
      fulfillment as never,
      panelProvisioning as never,
    );

    await expect(service.process(payment, 'customer-1')).resolves.toEqual(
      expect.objectContaining({ subscriptionId: 'subscription-1' }),
    );
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('insert into app_private.payments'),
      [payment.orderId, payment.paymentId, 'MAD', 9900],
    );
    expect(fulfillment.fulfillPaidOrder).toHaveBeenCalledWith(payment.orderId);
    expect(panelProvisioning.provisionPaidOrder).toHaveBeenCalledWith(
      payment.orderId,
    );
  });

  it('rejects confirmation from a different customer', async () => {
    const client = {
      query: jest.fn().mockResolvedValue({
        rows: [
          {
            id: payment.orderId,
            user_id: 'customer-1',
            amount_minor: '9900',
            currency: 'MAD',
            status: 'awaiting_payment',
          },
        ],
      }),
    };
    const service = new PaymentProcessingService(
      {
        withTransaction: (operation: (value: unknown) => unknown) =>
          operation(client),
      } as never,
      { fulfillPaidOrder: jest.fn() } as never,
      { provisionPaidOrder: jest.fn() } as never,
    );

    await expect(service.process(payment, 'customer-2')).rejects.toThrow(
      'does not belong to this customer',
    );
    expect(client.query).toHaveBeenCalledTimes(1);
  });
});
