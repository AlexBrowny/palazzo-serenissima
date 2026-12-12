// Аннуитетный платёж. Чистая функция без ввода-вывода. Все суммы — в сумах.

// price — цена квартиры, downPaymentPercent — первоначальный взнос в процентах от цены (0..90),
// annualRatePercent — ставка годовых в процентах (0..100), termYears — срок в годах (1..40).
// Суммы округляются до целого сума; переплата считается от округлённого платежа.
function calcMortgage({ price, downPaymentPercent, annualRatePercent, termYears }) {
  const months = termYears * 12;
  const downPayment = Math.round((price * downPaymentPercent) / 100);
  const loan = price - downPayment;
  const monthlyRate = annualRatePercent / 12 / 100;
  const monthlyPayment = monthlyRate === 0
    ? loan / months
    : (loan * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months));
  const monthly = Math.round(monthlyPayment);
  const totalPaid = monthly * months;
  return {
    loan,
    down_payment: downPayment,
    monthly_payment: monthly,
    months,
    total_paid: totalPaid,
    overpayment: totalPaid - loan,
  };
}

module.exports = { calcMortgage };
