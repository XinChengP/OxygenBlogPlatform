"use client";
import { useMotionValue } from "framer-motion";
import React, { useState, useEffect } from "react";
import { useMotionTemplate, motion } from "framer-motion";
import { cn } from "@/utils/cn";
import {getAvatarPath} from '@/setting/AboutSetting'
import  Image  from 'next/image'


export const EvervaultCard = ({
  text,
  className,
}: {
  text?: string;
  className?: string;
}) => {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const [randomString, setRandomString] = useState("");

  useEffect(() => {
    const str = generateRandomString(1500);
    setRandomString(str);
  }, []);

  function onMouseMove({ currentTarget, clientX, clientY }: any) {
    const { left, top } = currentTarget.getBoundingClientRect();
    mouseX.set(clientX - left);
    mouseY.set(clientY - top);

    const str = generateRandomString(1500);
    setRandomString(str);
  }

  return (
    <div
      className={cn(
        "p-0.5  bg-transparent aspect-square  flex items-center justify-center w-full h-full relative",
        className
      )}
    >
      <div
        onMouseMove={onMouseMove}
        className="group/card rounded-3xl w-full relative overflow-hidden bg-transparent flex items-center justify-center h-full"
      >
        <CardPattern
          mouseX={mouseX}
          mouseY={mouseY}
          randomString={randomString}
        />
        <div className="relative z-10 flex items-center justify-center">
          <div className="relative h-44 w-44  rounded-full flex items-center justify-center text-white font-bold text-4xl">
            <div className="absolute w-full h-full bg-transparent dark:bg-transparent blur-sm rounded-full overflow-hidden" />
            <Image
              src={getAvatarPath()} 
              alt="Avatar" 
              width={176} 
              height={176} 
              className="w-full h-full rounded-full object-cover" 
              priority={true}
              unoptimized={true}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export function CardPattern({ mouseX, mouseY, randomString }: any) {
  const maskImage = useMotionTemplate`radial-gradient(250px at ${mouseX}px ${mouseY}px, white, transparent)`;
  const mobileMaskImage = useMotionTemplate`radial-gradient(250px at 50% 50%, white, transparent)`;
  const style = { maskImage, WebkitMaskImage: maskImage };
  const mobileStyle = { maskImage: mobileMaskImage, WebkitMaskImage: mobileMaskImage };

  return (
    /*
      整层只是鼠标跟随的装饰字符雨，不承载信息。
      如果不 aria-hidden，读屏会在头像卡片里念出 1500 个随机字母。
    */
    <div className="pointer-events-none" aria-hidden="true">
      <div className="absolute inset-0 rounded-2xl  [mask-image:linear-gradient(white,transparent)] group-hover/card:opacity-50 md:opacity-0 opacity-100"></div>
      <motion.div
        className="absolute inset-0 rounded-2xl bg-gradient-to-r from-green-500 to-blue-700 md:opacity-0 opacity-100 group-hover/card:opacity-100 backdrop-blur-xl transition duration-500 md:block hidden"
        style={style}
      />
      <motion.div
        className="absolute inset-0 rounded-2xl bg-gradient-to-r from-green-500 to-blue-700 opacity-100 backdrop-blur-xl transition duration-500 md:hidden block"
        style={mobileStyle}
      />
      <motion.div
        className="absolute inset-0 rounded-2xl md:opacity-0 opacity-100 mix-blend-overlay group-hover/card:opacity-100 md:block hidden"
        style={style}
      >
        <p className="absolute inset-x-0 text-xs h-full break-words whitespace-pre-wrap text-white font-mono font-bold transition duration-500">
          {randomString}
        </p>
      </motion.div>
      <motion.div
        className="absolute inset-0 rounded-2xl opacity-100 mix-blend-overlay transition duration-500 md:hidden block"
        style={mobileStyle}
      >
        <p className="absolute inset-x-0 text-xs h-full break-words whitespace-pre-wrap text-white font-mono font-bold transition duration-500">
          {randomString}
        </p>
      </motion.div>
    </div>
  );
}

const characters =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const generateRandomString = (length: number) => {
  let result = "";
  for (let i = 0; i < length; i++) {
    result += characters.charAt(Math.floor(Math.random() * characters.length));
  }
  return result;
};

export const Icon = ({ className, ...rest }: any) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth="1.5"
      stroke="currentColor"
      className={className}
      {...rest}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m6-6H6" />
    </svg>
  );
};
