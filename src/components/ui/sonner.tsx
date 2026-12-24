import { Toaster as Sonner, toast } from "sonner";
import { useSteadyTap } from "@/lib/steadyTap";

type ToasterProps = React.ComponentProps<typeof Sonner>;

// Notices in the sheet's own style: newsprint, a hall-blue rule, square corners.
const Toaster = ({ ...props }: ToasterProps) => {
  const steadyTap = useSteadyTap();
  return (
    // Only here to listen: a notice can be tapped while a sheet is up.
    <div className="contents" {...steadyTap}>
      <Sonner
        theme="light"
        position="top-center"
        className="toaster group"
        // Below the clock, the camera and the strip that says the card is offline.
        offset={{ top: "calc(var(--safe-top) + 12px)" }}
        mobileOffset={{ top: "calc(var(--safe-top) + 8px)", left: 12, right: 12 }}
        toastOptions={{
          unstyled: false,
          classNames: {
            toast:
              "group toast !rounded-none !border-2 !border-hall !bg-news !text-ink !shadow-none font-voice text-[15px] leading-snug",
            title: "!font-hall !text-[18px] !font-bold !leading-tight",
            description: "!text-ink-soft",
            error: "!border-danger",
            // A full thumb's height. The margins let it reach into the notice's padding, so the
            // notice stays a slim bar.
            actionButton: "!-my-2 !-mr-2 !h-11 !rounded-none !bg-hall !px-4 !text-[18px] !text-white !font-hall !font-bold",
            cancelButton: "!rounded-none !bg-transparent !text-hall !font-hall !font-bold",
          },
        }}
        {...props}
      />
    </div>
  );
};

export { Toaster, toast };
