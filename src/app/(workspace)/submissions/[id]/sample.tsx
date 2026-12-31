import {
  ArrowRight,
  Layers,
  Globe2,
  LockKeyhole,
  Ellipsis,
} from "lucide-react";
import type { Channel, ProductLine } from "@prisma/client";
import { products } from "@/lib/review/intake";

const campaigns = {
  CREDIT_CARD: {
    art: "card",
    background: "bg-[#d8f5ee]",
    cta: "Explore the card",
  },
  MORTGAGE: { art: "home", background: "bg-[#e3f2f7]", cta: "Explore options" },
  PERSONAL_LOAN: {
    art: "wallet",
    background: "bg-[#fff0dc]",
    cta: "View loan details",
  },
};

// Decorative chrome and calls to action stay inert. The offer is always the saved copy.
export function Sample({
  channel,
  product,
  title,
  copy,
}: {
  channel: Channel;
  product: ProductLine;
  title: string;
  copy: string;
}) {
  const { art, background, cta } = campaigns[product];
  const brand = (
    <span className="inline-flex items-center gap-1 font-bold tracking-tight">
      <Layers size={18} />
      ClearPath
    </span>
  );
  const action = (
    <span className="inline-flex items-center gap-2 rounded-full bg-[#103e41] px-[1em] py-[.55em] text-white text-[.85em] font-bold">
      {cta}
      <ArrowRight size={14} />
    </span>
  );
  const artwork = (
    <div
      aria-hidden="true"
      className="w-full aspect-[300/230] bg-center bg-contain bg-no-repeat"
      style={{ backgroundImage: "url(/creative/" + art + ".svg)" }}
    />
  );
  const offer = <p className="whitespace-pre-wrap leading-snug">{copy}</p>;
  const heading = (
    <p className="text-[1.6em] leading-[1.1] tracking-tight font-bold">
      {title}
    </p>
  );
  const social = channel === "PAID_SOCIAL",
    email = channel === "EMAIL",
    landing = channel === "AFFILIATE_LANDING_PAGE";
  return (
    <div className="@container bg-white text-[#103e41]">
      <div className="text-[clamp(14px,3.25cqw,24px)]">
        {email && (
          <div className="px-[4%] py-3 flex gap-3 items-center">
            <Layers
              className="shrink-0 rounded-full bg-teal-800 p-2 text-white"
              size={36}
            />
            <div className="min-w-0">
              <p className="font-semibold">{title}</p>
              <p className="text-[.83em] text-slate-600">
                ClearPath Financial &lt;offers@clearpath.example&gt;
              </p>
            </div>
          </div>
        )}
        {landing && (
          <>
            <div className="flex justify-center items-center gap-2 bg-slate-100 p-2 text-slate-600 text-[.8em]">
              <LockKeyhole size={12} /> partners.example / clearpath
            </div>
            <div className="flex justify-between flex-wrap items-center px-[5%] py-3">
              {brand}
              <span className="text-[.8em]">Partner offer</span>
            </div>
          </>
        )}
        {social ? (
          <>
            <div className="p-[4%] space-y-3">
              <div className="flex gap-2 items-center">
                <Layers
                  className="rounded-full bg-teal-800 text-white p-2"
                  size={36}
                />
                <div>
                  <strong>ClearPath Financial</strong>
                  <p className="flex gap-1 items-center text-[.8em] text-slate-600">
                    Sponsored · <Globe2 size={12} />
                  </p>
                </div>
                <Ellipsis className="ml-auto" />
              </div>
              {offer}
            </div>
            <div
              className={
                background +
                " grid grid-cols-[1fr_46%] items-center px-[6%] py-[3%]"
              }
            >
              {heading}
              {artwork}
            </div>
            <div className="flex justify-between items-center gap-2 p-[3%] flex-wrap">
              <strong className="text-[.9em]">{products[product]}</strong>
              {action}
            </div>
          </>
        ) : (
          <div
            className={
              background +
              " grid grid-cols-[minmax(0,1fr)_40%] items-center px-[5%] py-[5%] gap-[2%]"
            }
          >
            <div className="space-y-[.75em]">
              {channel === "DISPLAY_AD" && brand}
              {email ? (
                <p className="font-serif text-[1.9em] leading-none">
                  {products[product]}
                </p>
              ) : (
                heading
              )}
              {offer}
              {action}
            </div>
            {artwork}
          </div>
        )}
      </div>
    </div>
  );
}
