import React, { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, Globe, HelpCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

const Login: React.FC = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  
  const { login, isLoading, isAuthenticated, user, needsRoleSelection } = useAuth();
  const location = useLocation();

  // Redirect if already authenticated and role is selected
  if (isAuthenticated) {
    if (needsRoleSelection) {
      return <Navigate to="/role-selector" replace />;
    }
    
    // Redirect based on selected role
    if (user?.selectedRole === 'admin') {
      return <Navigate to="/admin" replace />;
    } else if (user?.selectedRole === 'surveillance') {
      return <Navigate to="/surveillance" replace />;
    } else if (user?.selectedRole === 'access_control') {
      return <Navigate to="/access-control" replace />;
    }
    return <Navigate to="/role-selector" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username || !password) {
      setError('Please fill in all fields');
      return;
    }

    try {
      await login(username, password, rememberMe);
    } catch (err) {
      console.error('Login error:', err);
      
      // Display user-friendly error messages
      if (err instanceof Error) {
        if (err.message.includes('Cannot connect to server')) {
          setError('Cannot connect to server. Please contact your system administrator.');
        } else if (err.message.includes('Invalid credentials')) {
          setError('Invalid username or password. Please try again.');
        } else if (err.message.includes('does not have access')) {
          setError('Access denied. You do not have permission to use this system.');
        } else {
          setError(err.message);
        }
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    }
  };

  return (
    <div className="min-h-screen relative" style={{
      background: 'radial-gradient(50% 50% at 50% 50%, #666666 26.93%, #000000 100%)',
      boxShadow: '0px 3px 6px rgba(18, 15, 40, 0.12)'
    }}>
      {/* Header */}
      <div className="absolute top-0 left-0 right-0 h-16 bg-white shadow-sm flex items-center justify-between px-4">
        <div className="flex items-center space-x-3">
          <img 
            src="/logoksf.png" 
            alt="KSF Logo" 
            className="w-8 h-8 object-contain"
          />
          <span className="text-sm sm:text-xl font-bold text-gray-900 truncate" style={{ fontFamily: 'Inria Serif' }}>
            KOINONIA SPECIAL FORCES
          </span>
        </div>
        <div className="flex items-center space-x-4">
          <Globe className="w-5 h-5 text-gray-600 cursor-pointer hover:text-gray-900" />
          <HelpCircle className="w-5 h-5 text-gray-600 cursor-pointer hover:text-gray-900" />
        </div>
      </div>

      {/* Main Content */}
      <div className="flex items-center justify-center min-h-screen pt-16 px-4 pb-8">
        <div className="flex flex-col lg:flex-row items-center justify-center gap-8 w-full max-w-5xl">
          {/* Left side - Logo Container */}
          <div className="hidden lg:block w-[439px] h-[409px] relative flex-shrink-0">
            <div
              className="w-[409px] h-[409px] absolute left-[15px] top-0 rounded-[20px] bg-cover bg-center"
              style={{
                backgroundImage: 'url(/logoksf.png)',
                backgroundSize: 'contain',
                backgroundRepeat: 'no-repeat'
              }}
            />
          </div>

          {/* Right side - Login Form */}
          <div
            className="w-full max-w-[519px] min-h-[494px] bg-white rounded-lg relative"
            style={{
              boxShadow: '0px 0px 2px rgba(23, 26, 31, 0.12), 0px 2px 5px rgba(23, 26, 31, 0.09)'
            }}
          >
            {/* Welcome Text */}
            <div className="absolute left-[31px] top-[28px]">
              <h1 
                className="text-[32px] font-bold leading-[48px] text-[#171A1F]"
                style={{ fontFamily: 'Inria Serif' }}
              >
                Welcome back 👋
              </h1>
            </div>

            <div className="absolute left-[31px] top-[80px]">
              <p 
                className="text-[20px] leading-[30px] text-[#9095A0]"
                style={{ fontFamily: 'Inria Serif' }}
              >
                Log in your account
              </p>
            </div>

            <form onSubmit={handleSubmit}>
              {error && (
                <div className="absolute left-[34px] right-[34px] top-[130px] p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">
                  {error}
                </div>
              )}

              {/* Email Input */}
              <div className="absolute left-[34px] right-[34px] top-[170px] h-[43px]">
                <div className="relative w-full h-full bg-[#F3F4F6] rounded-lg">
                  <Mail className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#9095A0]" />
                  <input
                    type="text"
                    autoComplete="username"
                    placeholder="Enter your username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full h-full pl-12 pr-4 bg-transparent border-none outline-none text-[16px] leading-[26px] text-gray-900 placeholder-[#BCC1CA]"
                    style={{ fontFamily: 'Open Sans' }}
                  />
                </div>
              </div>

              {/* Password Input */}
              <div className="absolute left-[34px] right-[34px] top-[238px] h-[43px]">
                <div className="relative w-full h-full bg-[#F3F4F6] rounded-lg">
                  <Lock className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-[#9095A0]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-full pl-12 pr-12 bg-transparent border-none outline-none text-[16px] leading-[26px] text-gray-900 placeholder-[#BCC1CA]"
                    style={{ fontFamily: 'Open Sans' }}
                  />
                  <button
                    type="button"
                    className="absolute right-4 top-1/2 transform -translate-y-1/2 text-[#9095A0] hover:text-gray-600"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {/* Remember Me Checkbox */}
              <div className="absolute left-[33px] right-[33px] top-[298px] h-[22px]">
                <div className="flex items-center">
                  <div className="relative">
                    <input
                      id="remember-me"
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 bg-[#644FDC] border-none rounded-sm focus:ring-0 focus:ring-offset-0"
                    />
                    {rememberMe && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <svg className="w-3 h-3 text-[#F4F2FC]" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                      </div>
                    )}
                  </div>
                  <label 
                    htmlFor="remember-me" 
                    className="ml-[22px] text-[14px] leading-[22px] text-[#171A1F] cursor-pointer"
                    style={{ fontFamily: 'Open Sans' }}
                  >
                    Remember me
                  </label>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="absolute left-[34px] right-[33px] top-[344px] h-[44px] bg-[#7D6CE2] rounded-lg flex items-center justify-center hover:bg-[#6B5DD6] transition-colors disabled:opacity-50"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span 
                    className="text-[16px] leading-[26px] text-white font-normal"
                    style={{ fontFamily: 'Open Sans' }}
                  >
                    Continue
                  </span>
                )}
              </button>
            </form>

            {/* System Info */}
            <div className="absolute left-[34px] right-[34px] bottom-[20px] p-3 bg-gray-50 rounded-lg border border-gray-200">
              <p className="text-xs text-gray-600 mb-1 font-medium">Koinonia Security Force</p>
              <p className="text-xs text-gray-500">Enter your credentials to access the system</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;