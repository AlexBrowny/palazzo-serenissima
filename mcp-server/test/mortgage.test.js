const test = require('node:test');
const assert = require('node:assert/strict');
const { calcMortgage } = require('../mortgage.js');

// Независимая проверка: гасим кредит помесячно с найденным платежом, остаток должен стать ~0
function remainingAfter(loan, annualRatePercent, months, payment) {
  const r = annualRatePercent / 12 / 100;
  let balance = loan;
  for (let i = 0; i < months; i++) balance = balance * (1 + r) - payment;
  return balance;
}

test('3 млрд, взнос 20%, 24% годовых, 15 лет: платёж гасит кредит за срок', () => {
  const m = calcMortgage({ price: 3_000_000_000, downPaymentPercent: 20, annualRatePercent: 24, termYears: 15 });
  assert.equal(m.down_payment, 600_000_000);
  assert.equal(m.loan, 2_400_000_000);
  assert.equal(m.months, 180);
  assert.ok(m.monthly_payment > 49_000_000 && m.monthly_payment < 50_000_000, String(m.monthly_payment));
  assert.ok(Math.abs(remainingAfter(m.loan, 24, 180, m.monthly_payment)) < 1_000_000, 'остаток после последнего платежа ~0');
  assert.equal(m.total_paid, m.monthly_payment * 180);
  assert.equal(m.overpayment, m.total_paid - m.loan);
});

test('известное значение: 100 млн, ставка 12%, 1 год — платёж около 8 884 879', () => {
  const m = calcMortgage({ price: 100_000_000, downPaymentPercent: 0, annualRatePercent: 12, termYears: 1 });
  assert.ok(Math.abs(m.monthly_payment - 8_884_879) <= 1, String(m.monthly_payment));
});

test('ставка 0%: кредит делится поровну, переплата нулевая', () => {
  const m = calcMortgage({ price: 1_200_000_000, downPaymentPercent: 50, annualRatePercent: 0, termYears: 5 });
  assert.equal(m.loan, 600_000_000);
  assert.equal(m.monthly_payment, 10_000_000);
  assert.equal(m.overpayment, 0);
});

test('чем выше ставка и срок, тем больше переплата; чем больше взнос, тем меньше платёж', () => {
  const base = { price: 2_000_000_000, downPaymentPercent: 20, annualRatePercent: 20, termYears: 10 };
  const a = calcMortgage(base);
  assert.ok(calcMortgage({ ...base, annualRatePercent: 25 }).overpayment > a.overpayment);
  assert.ok(calcMortgage({ ...base, termYears: 15 }).overpayment > a.overpayment);
  assert.ok(calcMortgage({ ...base, downPaymentPercent: 40 }).monthly_payment < a.monthly_payment);
});

test('все суммы — целые числа', () => {
  const m = calcMortgage({ price: 1_539_000_000, downPaymentPercent: 15.5, annualRatePercent: 21.7, termYears: 7 });
  for (const k of ['loan', 'down_payment', 'monthly_payment', 'total_paid', 'overpayment']) {
    assert.ok(Number.isInteger(m[k]), k);
  }
});
