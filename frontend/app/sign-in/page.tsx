'use client';

import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Building2, UserRound, ArrowRight } from 'lucide-react';

export default function SignInChooserPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-primary/5 flex items-center justify-center p-6">
      <div className="w-full max-w-3xl">
        {/* Logo */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-center gap-3 mb-10"
        >
          <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-primary to-emerald-600 flex items-center justify-center shadow-lg shadow-primary/25 p-2">
            <Image
              src="/images/brand/Workera_logo_icon.png"
              alt="Workera"
              width={40}
              height={40}
              className="object-contain"
            />
          </div>
          <span className="text-3xl font-bold bg-gradient-to-r from-primary to-emerald-600 bg-clip-text text-transparent">
            Workera
          </span>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="text-center mb-10"
        >
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
            Welcome back
          </h1>
          <p className="text-gray-600 text-lg">
            Choose how you want to sign in
          </p>
        </motion.div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Recruiter Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
          >
            <Link
              href="/login"
              className="group block bg-white rounded-2xl border border-gray-200 p-8 shadow-sm hover:shadow-xl hover:border-primary/40 hover:-translate-y-1 transition-all"
            >
              <div className="h-14 w-14 rounded-xl bg-gradient-to-br from-primary to-emerald-600 flex items-center justify-center text-white shadow-lg shadow-primary/25 mb-5">
                <Building2 className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">
                Recruiter / Employer
              </h2>
              <p className="text-gray-600 mb-6 text-sm leading-relaxed">
                Manage jobs, review applicants, run AI ranking, and track your hiring pipeline.
              </p>
              <div className="inline-flex items-center gap-2 text-primary font-semibold text-sm">
                Sign in as recruiter
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          </motion.div>

          {/* Candidate Card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <Link
              href="/portal/login"
              className="group block bg-white rounded-2xl border border-gray-200 p-8 shadow-sm hover:shadow-xl hover:border-primary/40 hover:-translate-y-1 transition-all"
            >
              <div className="h-14 w-14 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/25 mb-5">
                <UserRound className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">
                Candidate / Job Seeker
              </h2>
              <p className="text-gray-600 mb-6 text-sm leading-relaxed">
                Track applications, prepare for interviews, and discover new opportunities.
              </p>
              <div className="inline-flex items-center gap-2 text-emerald-600 font-semibold text-sm">
                Sign in as candidate
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </div>
            </Link>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="text-center mt-10 space-y-2"
        >
          <p className="text-gray-600">
            Don't have an account?{' '}
            <Link href="/get-started" className="text-primary font-semibold hover:underline">
              Start free trial
            </Link>{' '}
            or{' '}
            <Link href="/portal/register" className="text-emerald-600 font-semibold hover:underline">
              register as candidate
            </Link>
          </p>
          <Link
            href="/"
            className="inline-block text-sm text-gray-500 hover:text-gray-700 transition-colors"
          >
            ← Back to home
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
