package com.springreport.usherdemo.utils;

import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.ModelAndView;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
/**这是SpringMVC需要的SSM框架的代码需要在web.xml上注册**/
public class UserInterceptor implements HandlerInterceptor {
   //在目标方法执行前 执行
    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws Exception {
        System.out.println("Spring MVC拦截器 - 预处理（Controller执行前）");
        // 可添加登录校验、权限控制等逻辑
        return true; // 放行请求
        //return HandlerInterceptor.super.preHandle(request, response, handler);
    }

    //在目标方法执行后 执行
    @Override
    public void postHandle(HttpServletRequest request, HttpServletResponse response, Object handler, ModelAndView modelAndView) throws Exception {
        System.out.println("Spring MVC拦截器 - 后处理（Controller执行后，视图渲染前）");
        //HandlerInterceptor.super.postHandle(request, response, handler, modelAndView);
    }

    //在流程都执行完毕后执行
    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) throws Exception {
        System.out.println("Spring MVC拦截器 - 完成处理（视图渲染后）");
        //HandlerInterceptor.super.afterCompletion(request, response, handler, ex);
    }
}
