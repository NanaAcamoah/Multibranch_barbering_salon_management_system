"use client";

import { Button } from "@/components/ui/button";

export function PrintPayslip() {
  return (
    <Button type="button" className="min-h-11" variant="outline" onClick={() => window.print()}>
      Print payslip
    </Button>
  );
}
