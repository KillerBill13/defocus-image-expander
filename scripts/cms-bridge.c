/* Optional isolated Little CMS worker bridge. All arrays contain at most 4096 samples. */
#include <lcms2.h>
#include <string.h>
static cmsHTRANSFORM forward, backward;
static double source[4096*3], target[4096*3];
static int channels;
void df_close(void) {
  if(forward) cmsDeleteTransform(forward);
  if(backward) cmsDeleteTransform(backward);
  forward = backward = NULL;
}
int df_open(void *bytes, int length, int gray) {
  df_close();
  cmsHPROFILE p=cmsOpenProfileFromMem(bytes,length);
  if(!p) return 0;
  cmsHPROFILE xyz=cmsCreateXYZProfile();
  if(!xyz){cmsCloseProfile(p);return 0;}
  unsigned type=gray?TYPE_GRAY_DBL:TYPE_RGB_DBL;
  channels=gray?1:3;
  forward=cmsCreateTransform(p,type,xyz,TYPE_XYZ_DBL,INTENT_RELATIVE_COLORIMETRIC,cmsFLAGS_NOOPTIMIZE);
  backward=cmsCreateTransform(xyz,TYPE_XYZ_DBL,p,type,INTENT_RELATIVE_COLORIMETRIC,cmsFLAGS_NOOPTIMIZE);
  cmsCloseProfile(p);cmsCloseProfile(xyz);
  if(!forward||!backward){df_close();return 0;}
  return 1;
}
double *df_buffer(void){return source;}
void df_transform(int n,int reverse){
  if(n<=0||n>4096) return;
  cmsDoTransform(reverse?backward:forward,source,target,n);
  memcpy(source,target,sizeof(double)*n*(reverse?channels:3));
}
