import { exportPayroll } from "../exports";

export async function GET(request: Request) {
  return exportPayroll(new URL(request.url).searchParams);
}
