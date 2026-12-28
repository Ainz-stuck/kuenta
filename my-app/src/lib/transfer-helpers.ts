export interface TransferLegRef {
  id: string;
  account_id: string;
  transfer_group_id: string | null;
}

export function buildTransferLegsByGroup(
  legs: readonly TransferLegRef[]
): Map<string, Array<{ id: string; account_id: string }>> {
  const legsByGroup = new Map<
    string,
    Array<{ id: string; account_id: string }>
  >();

  for (const leg of legs) {
    if (!leg.transfer_group_id) continue;
    const existing = legsByGroup.get(leg.transfer_group_id) ?? [];
    existing.push({ id: leg.id, account_id: leg.account_id });
    legsByGroup.set(leg.transfer_group_id, existing);
  }

  return legsByGroup;
}

export function findTransferCounterpart(
  tx: { id: string; transfer_group_id: string | null },
  legsByGroup: Map<string, Array<{ id: string; account_id: string }>>
): { id: string; account_id: string } | null {
  if (!tx.transfer_group_id) {
    return null;
  }
  const legs = legsByGroup.get(tx.transfer_group_id);
  if (!legs) {
    return null;
  }
  return legs.find((leg) => leg.id !== tx.id) ?? null;
}

export function resolveTransferTitle(opts: {
  isInflow: boolean;
  counterpartName: string | null;
}): string {
  const name = opts.counterpartName?.trim() || null;
  if (name) {
    return opts.isInflow ? `Transfer from ${name}` : `Transfer to ${name}`;
  }
  return opts.isInflow ? 'Transfer in' : 'Transfer out';
}
