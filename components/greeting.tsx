import { motion } from "framer-motion";

export const Greeting = () => (
	<div
		className="mx-flex size-full max-w-3xl flex-col justify-center font-serif"
		key="overview"
	>
		<motion.div
			animate={{ opacity: 1, y: 0 }}
			className="text-xl text-zinc-500 md:text-2xl"
			exit={{ opacity: 0, y: 10 }}
			initial={{ opacity: 0, y: 10 }}
			transition={{ delay: 0.6 }}
		>
			What wants to emerge?
		</motion.div>
	</div>
);
