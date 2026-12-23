export type PublicDeal = "buy" | "rent";

export function contractTypeForDeal(deal: PublicDeal) {
  return deal === "rent" ? "رهن و اجاره" : "فروش";
}

export function readPublicDeal(params: Pick<URLSearchParams, "get">): PublicDeal {
  const contract = params.get("contractType");
  if (contract === "رهن و اجاره") return "rent";
  if (contract === "فروش") return "buy";
  return params.get("deal") === "rent" ? "rent" : "buy";
}

export function withPublicDeal(params: {toString(): string}, deal: PublicDeal) {
  const next = new URLSearchParams(params.toString());
  next.set("deal", deal);
  next.set("contractType", contractTypeForDeal(deal));
  next.delete("page");
  return next;
}
