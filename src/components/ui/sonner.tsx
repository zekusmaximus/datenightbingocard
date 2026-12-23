import { Toaster as Sonner, toast } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

// Notices in the sheet's own style: newsprint, a hall-blue rule, square corners.
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="top-center"
      className="toaster group"
      offset={12}
      toastOptions={{
        unstyled: false,
        classNames: {
          toast:
            "group toast !rounded-none !border-2 !border-hall !bg-news !text-ink !shadow-none font-voice text-[15px] leading-snug",
          title: "!font-hall !text-[18px] !font-bold !leading-tight",
          description: "!text-ink-soft",
          error: "!border-danger",
          actionButton: "!rounded-none !bg-hall !text-white !font-hall !font-bold",
          cancelButton: "!rounded-none !bg-news-2 !text-ink !font-hall",
        },
      }}
      {...props}
    />
  );
};

export { Toaster, toast };
