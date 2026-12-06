"use client";

import {Swiper, SwiperSlide} from "swiper/react";
import {Keyboard, Zoom} from "swiper/modules";
import "swiper/css";
import "swiper/css/zoom";
import styles from "./detail.module.css";

export default function GallerySlides({photos, title, initial, onSlide}: {
  photos: string[];
  title: string;
  initial: number;
  onSlide: (index: number) => void;
}) {
  return <Swiper className={styles.lightbox} dir="rtl" modules={[Keyboard, Zoom]} keyboard={{enabled: true}}
    zoom={{maxRatio: 3}} initialSlide={initial} onSlideChange={swiper => onSlide(swiper.activeIndex)}>
    {photos.map((src, index) => <SwiperSlide key={`${src}-${index}`}>
      <div className="swiper-zoom-container">
        <img src={src} alt={`${title}؛ تصویر ${index + 1}`} loading={index === initial ? "eager" : "lazy"} decoding="async"/>
      </div>
    </SwiperSlide>)}
  </Swiper>;
}
