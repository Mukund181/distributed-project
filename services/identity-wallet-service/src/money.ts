export function rupeesToPaisa(amountRupees: number) {
  if (!Number.isInteger(amountRupees) || amountRupees <= 0) throw new Error('invalid_rupee_amount');
  return amountRupees * 100;
}
