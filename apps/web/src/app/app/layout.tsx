import CavosHost from "./cavos-host";

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <>
      {children}
      <CavosHost />
    </>
  );
}
