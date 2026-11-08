"use client";
import {useParams} from "next/navigation";
import {PublicReputation} from "@/components/public-reputation";
export default function Page(){const {slug}=useParams<{slug:string}>();return <PublicReputation key={slug} slug={slug}/>;}
