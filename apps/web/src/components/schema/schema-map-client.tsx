"use client";
import dynamic from "next/dynamic";
import type { SchemaModel } from "@mrs/core/features/schema/model";

const ErMap = dynamic(() => import("./er-map"), { ssr: false, loading: () => <div className="skeleton" style={{ height: 620 }} /> });
export function SchemaMapClient({ model }: { model: SchemaModel }) {
  return <ErMap model={model} height={620} />;
}
