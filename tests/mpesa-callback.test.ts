import { describe, expect, it } from 'vitest';
import { parseMpesaStkCallback } from '@/lib/mpesa-utils';

describe('parseMpesaStkCallback', () => {
  it('parses a successful callback with payment metadata', () => {
    expect(parseMpesaStkCallback({
      Body: { stkCallback: {
        MerchantRequestID: 'merchant-1',
        CheckoutRequestID: 'checkout-1',
        ResultCode: 0,
        ResultDesc: 'The service request is processed successfully.',
        CallbackMetadata: { Item: [
          { Name: 'Amount', Value: 600 },
          { Name: 'MpesaReceiptNumber', Value: 'QAB12XYZ' },
          { Name: 'PhoneNumber', Value: 254712345678 }
        ] }
      } }
    })).toEqual({
      checkoutRequestId: 'checkout-1',
      merchantRequestId: 'merchant-1',
      resultCode: 0,
      resultDescription: 'The service request is processed successfully.',
      amount: 600,
      receiptNumber: 'QAB12XYZ',
      phone: '254712345678'
    });
  });

  it('accepts a failed callback without success metadata', () => {
    expect(parseMpesaStkCallback({
      Body: { stkCallback: {
        MerchantRequestID: 'merchant-2',
        CheckoutRequestID: 'checkout-2',
        ResultCode: 1032,
        ResultDesc: 'Request cancelled by user'
      } }
    })?.resultCode).toBe(1032);
  });

  it.each([null, {}, { Body: { stkCallback: { CheckoutRequestID: 'x', MerchantRequestID: 'y', ResultCode: 0.5 } } }])(
    'rejects malformed callback payloads',
    (payload) => expect(parseMpesaStkCallback(payload)).toBeNull()
  );

  it('does not throw when callback metadata is not an array', () => {
    expect(parseMpesaStkCallback({
      Body: { stkCallback: {
        MerchantRequestID: 'merchant-3',
        CheckoutRequestID: 'checkout-3',
        ResultCode: 0,
        CallbackMetadata: { Item: 'invalid' }
      } }
    })?.amount).toBeNull();
  });
});
