//Maya ASCII 2020 scene
//Name: wupai-maya-sphere.ma
//Last modified: Wed, Dec 02, 2026 04:26:09 PM
//Codeset: 936
requires maya "2020";
currentUnit -l centimeter -a degree -t film;
fileInfo "application" "maya";
fileInfo "product" "Maya 2020";
fileInfo "version" "2020";
fileInfo "cutIdentifier" "202011110415-b1e20b88e2";
fileInfo "osv" "Microsoft Windows 8 Business Edition, 64-bit  (Build 9200)\n";
fileInfo "UUID" "60394EB5-4BDD-FC26-4A65-909D7246B429";
createNode transform -s -n "persp";
	rename -uid "576F1E8A-4B4B-C1EF-7871-09A1D02A1410";
	setAttr ".v" no;
	setAttr ".t" -type "double3" 28 21 28 ;
	setAttr ".r" -type "double3" -27.938352729602379 44.999999999999972 -5.172681101354183e-14 ;
createNode camera -s -n "perspShape" -p "persp";
	rename -uid "57F439ED-471A-688A-359E-4EB61D5CB750";
	setAttr -k off ".v" no;
	setAttr ".fl" 34.999999999999993;
	setAttr ".coi" 44.82186966202994;
	setAttr ".imn" -type "string" "persp";
	setAttr ".den" -type "string" "persp_depth";
	setAttr ".man" -type "string" "persp_mask";
	setAttr ".hc" -type "string" "viewSet -p %camera";
createNode transform -s -n "top";
	rename -uid "2A7B8B0B-4BB6-FF0E-CE13-DF8275BF7782";
	setAttr ".v" no;
	setAttr ".t" -type "double3" 0 1000.1 0 ;
	setAttr ".r" -type "double3" -90 0 0 ;
createNode camera -s -n "topShape" -p "top";
	rename -uid "4DDE9E78-4ABA-0E9D-A48B-56BEF0052988";
	setAttr -k off ".v" no;
	setAttr ".rnd" no;
	setAttr ".coi" 1000.1;
	setAttr ".ow" 30;
	setAttr ".imn" -type "string" "top";
	setAttr ".den" -type "string" "top_depth";
	setAttr ".man" -type "string" "top_mask";
	setAttr ".hc" -type "string" "viewSet -t %camera";
	setAttr ".o" yes;
createNode transform -s -n "front";
	rename -uid "D5A3291D-432D-105F-0641-2EBAA7B8364F";
	setAttr ".v" no;
	setAttr ".t" -type "double3" 0 0 1000.1 ;
createNode camera -s -n "frontShape" -p "front";
	rename -uid "601A2E0C-4698-3A23-2059-48815F023086";
	setAttr -k off ".v" no;
	setAttr ".rnd" no;
	setAttr ".coi" 1000.1;
	setAttr ".ow" 30;
	setAttr ".imn" -type "string" "front";
	setAttr ".den" -type "string" "front_depth";
	setAttr ".man" -type "string" "front_mask";
	setAttr ".hc" -type "string" "viewSet -f %camera";
	setAttr ".o" yes;
createNode transform -s -n "side";
	rename -uid "9F69027F-42E4-83B9-98D0-48A74683EB90";
	setAttr ".v" no;
	setAttr ".t" -type "double3" 1000.1 0 0 ;
	setAttr ".r" -type "double3" 0 90 0 ;
createNode camera -s -n "sideShape" -p "side";
	rename -uid "5EB0CA5B-4289-A734-5FAF-F188881AC257";
	setAttr -k off ".v" no;
	setAttr ".rnd" no;
	setAttr ".coi" 1000.1;
	setAttr ".ow" 30;
	setAttr ".imn" -type "string" "side";
	setAttr ".den" -type "string" "side_depth";
	setAttr ".man" -type "string" "side_mask";
	setAttr ".hc" -type "string" "viewSet -s %camera";
	setAttr ".o" yes;
createNode transform -n "ModelRoot";
	rename -uid "2B12E098-418E-6822-5424-508166B3BBD3";
	setAttr ".t" -type "double3" 5 6 7 ;
createNode transform -n "Round" -p "ModelRoot";
	rename -uid "91AA0911-49FF-6217-5DC3-1FBD4CFBFBC3";
	setAttr ".r" -type "double3" 10 20 29.999999999999996 ;
createNode mesh -n "RoundShape" -p "Round";
	rename -uid "135E02FE-4913-AEA4-D716-DD95F4954A1B";
	setAttr -k off ".v";
	setAttr ".vir" yes;
	setAttr ".vif" yes;
	setAttr ".uvst[0].uvsn" -type "string" "map1";
	setAttr -s 61 ".uvst[0].uvsp[0:60]" -type "float2" 0 0.16666667 0.125
		 0.16666667 0.25 0.16666667 0.375 0.16666667 0.5 0.16666667 0.625 0.16666667 0.75
		 0.16666667 0.875 0.16666667 1 0.16666667 0 0.33333334 0.125 0.33333334 0.25 0.33333334
		 0.375 0.33333334 0.5 0.33333334 0.625 0.33333334 0.75 0.33333334 0.875 0.33333334
		 1 0.33333334 0 0.5 0.125 0.5 0.25 0.5 0.375 0.5 0.5 0.5 0.625 0.5 0.75 0.5 0.875
		 0.5 1 0.5 0 0.66666669 0.125 0.66666669 0.25 0.66666669 0.375 0.66666669 0.5 0.66666669
		 0.625 0.66666669 0.75 0.66666669 0.875 0.66666669 1 0.66666669 0 0.83333337 0.125
		 0.83333337 0.25 0.83333337 0.375 0.83333337 0.5 0.83333337 0.625 0.83333337 0.75
		 0.83333337 0.875 0.83333337 1 0.83333337 0.0625 0 0.1875 0 0.3125 0 0.4375 0 0.5625
		 0 0.6875 0 0.8125 0 0.9375 0 0.0625 1 0.1875 1 0.3125 1 0.4375 1 0.5625 1 0.6875
		 1 0.8125 1 0.9375 1;
	setAttr ".cuvs" -type "string" "map1";
	setAttr ".dcc" -type "string" "Diffuse";
	setAttr ".covm[0]"  0 1 1;
	setAttr ".cdvm[0]"  0 1 1;
	setAttr -s 42 ".vt[0:41]"  0.35355335 -0.86602539 -0.35355335 0 -0.86602539 -0.49999994
		 -0.35355335 -0.86602539 -0.35355335 -0.49999994 -0.86602539 0 -0.35355335 -0.86602539 0.35355335
		 0 -0.86602539 0.49999997 0.35355338 -0.86602539 0.35355338 0.5 -0.86602539 0 0.6123724 -0.49999997 -0.6123724
		 0 -0.49999997 -0.86602533 -0.6123724 -0.49999997 -0.6123724 -0.86602533 -0.49999997 0
		 -0.6123724 -0.49999997 0.6123724 0 -0.49999997 0.86602539 0.61237246 -0.49999997 0.61237246
		 0.86602545 -0.49999997 0 0.70710671 0 -0.70710671 0 0 -0.99999988 -0.70710671 0 -0.70710671
		 -0.99999988 0 0 -0.70710671 0 0.70710671 0 0 0.99999994 0.70710677 0 0.70710677 1 0 0
		 0.6123724 0.49999997 -0.6123724 0 0.49999997 -0.86602533 -0.6123724 0.49999997 -0.6123724
		 -0.86602533 0.49999997 0 -0.6123724 0.49999997 0.6123724 0 0.49999997 0.86602539
		 0.61237246 0.49999997 0.61237246 0.86602545 0.49999997 0 0.35355335 0.86602539 -0.35355335
		 0 0.86602539 -0.49999994 -0.35355335 0.86602539 -0.35355335 -0.49999994 0.86602539 0
		 -0.35355335 0.86602539 0.35355335 0 0.86602539 0.49999997 0.35355338 0.86602539 0.35355338
		 0.5 0.86602539 0 0 -1 0 0 1 0;
	setAttr -s 88 ".ed[0:87]"  0 1 0 1 2 0 2 3 0 3 4 0 4 5 0 5 6 0 6 7 0
		 7 0 0 8 9 0 9 10 0 10 11 0 11 12 0 12 13 0 13 14 0 14 15 0 15 8 0 16 17 0 17 18 0
		 18 19 0 19 20 0 20 21 0 21 22 0 22 23 0 23 16 0 24 25 0 25 26 0 26 27 0 27 28 0 28 29 0
		 29 30 0 30 31 0 31 24 0 32 33 0 33 34 0 34 35 0 35 36 0 36 37 0 37 38 0 38 39 0 39 32 0
		 0 8 0 1 9 0 2 10 0 3 11 0 4 12 0 5 13 0 6 14 0 7 15 0 8 16 0 9 17 0 10 18 0 11 19 0
		 12 20 0 13 21 0 14 22 0 15 23 0 16 24 0 17 25 0 18 26 0 19 27 0 20 28 0 21 29 0 22 30 0
		 23 31 0 24 32 0 25 33 0 26 34 0 27 35 0 28 36 0 29 37 0 30 38 0 31 39 0 40 0 0 40 1 0
		 40 2 0 40 3 0 40 4 0 40 5 0 40 6 0 40 7 0 32 41 0 33 41 0 34 41 0 35 41 0 36 41 0
		 37 41 0 38 41 0 39 41 0;
	setAttr -s 48 -ch 176 ".fc[0:47]" -type "polyFaces" 
		f 4 0 41 -9 -41
		mu 0 4 0 1 10 9
		f 4 1 42 -10 -42
		mu 0 4 1 2 11 10
		f 4 2 43 -11 -43
		mu 0 4 2 3 12 11
		f 4 3 44 -12 -44
		mu 0 4 3 4 13 12
		f 4 4 45 -13 -45
		mu 0 4 4 5 14 13
		f 4 5 46 -14 -46
		mu 0 4 5 6 15 14
		f 4 6 47 -15 -47
		mu 0 4 6 7 16 15
		f 4 7 40 -16 -48
		mu 0 4 7 8 17 16
		f 4 8 49 -17 -49
		mu 0 4 9 10 19 18
		f 4 9 50 -18 -50
		mu 0 4 10 11 20 19
		f 4 10 51 -19 -51
		mu 0 4 11 12 21 20
		f 4 11 52 -20 -52
		mu 0 4 12 13 22 21
		f 4 12 53 -21 -53
		mu 0 4 13 14 23 22
		f 4 13 54 -22 -54
		mu 0 4 14 15 24 23
		f 4 14 55 -23 -55
		mu 0 4 15 16 25 24
		f 4 15 48 -24 -56
		mu 0 4 16 17 26 25
		f 4 16 57 -25 -57
		mu 0 4 18 19 28 27
		f 4 17 58 -26 -58
		mu 0 4 19 20 29 28
		f 4 18 59 -27 -59
		mu 0 4 20 21 30 29
		f 4 19 60 -28 -60
		mu 0 4 21 22 31 30
		f 4 20 61 -29 -61
		mu 0 4 22 23 32 31
		f 4 21 62 -30 -62
		mu 0 4 23 24 33 32
		f 4 22 63 -31 -63
		mu 0 4 24 25 34 33
		f 4 23 56 -32 -64
		mu 0 4 25 26 35 34
		f 4 24 65 -33 -65
		mu 0 4 27 28 37 36
		f 4 25 66 -34 -66
		mu 0 4 28 29 38 37
		f 4 26 67 -35 -67
		mu 0 4 29 30 39 38
		f 4 27 68 -36 -68
		mu 0 4 30 31 40 39
		f 4 28 69 -37 -69
		mu 0 4 31 32 41 40
		f 4 29 70 -38 -70
		mu 0 4 32 33 42 41
		f 4 30 71 -39 -71
		mu 0 4 33 34 43 42
		f 4 31 64 -40 -72
		mu 0 4 34 35 44 43
		f 3 -1 -73 73
		mu 0 3 1 0 45
		f 3 -2 -74 74
		mu 0 3 2 1 46
		f 3 -3 -75 75
		mu 0 3 3 2 47
		f 3 -4 -76 76
		mu 0 3 4 3 48
		f 3 -5 -77 77
		mu 0 3 5 4 49
		f 3 -6 -78 78
		mu 0 3 6 5 50
		f 3 -7 -79 79
		mu 0 3 7 6 51
		f 3 -8 -80 72
		mu 0 3 8 7 52
		f 3 32 81 -81
		mu 0 3 36 37 53
		f 3 33 82 -82
		mu 0 3 37 38 54
		f 3 34 83 -83
		mu 0 3 38 39 55
		f 3 35 84 -84
		mu 0 3 39 40 56
		f 3 36 85 -85
		mu 0 3 40 41 57
		f 3 37 86 -86
		mu 0 3 41 42 58
		f 3 38 87 -87
		mu 0 3 42 43 59
		f 3 39 80 -88
		mu 0 3 43 44 60;
	setAttr ".cd" -type "dataPolyComponent" Index_Data Edge 0 ;
	setAttr ".cvd" -type "dataPolyComponent" Index_Data Vertex 0 ;
	setAttr ".pd[0]" -type "dataPolyComponent" Index_Data UV 0 ;
	setAttr ".hfd" -type "dataPolyComponent" Index_Data Face 0 ;
	setAttr ".ndt" 0;
createNode lightLinker -s -n "lightLinker1";
	rename -uid "C01BBC0F-41BD-E9AA-1086-598F1BD47C3D";
	setAttr -s 3 ".lnk";
	setAttr -s 3 ".slnk";
createNode displayLayerManager -n "layerManager";
	rename -uid "72BA56E3-4D73-5B7C-80DB-87BED58E27E1";
createNode displayLayer -n "defaultLayer";
	rename -uid "56363061-4E61-A09C-D28D-778298B60672";
createNode renderLayerManager -n "renderLayerManager";
	rename -uid "502357CA-4455-2BC1-5F37-6B97F0F1F431";
createNode renderLayer -n "defaultRenderLayer";
	rename -uid "02FA53F1-4521-3009-7066-15B3C7F53204";
	setAttr ".g" yes;
createNode lambert -n "Green";
	rename -uid "D5448940-411A-4746-F2C4-2DB193C0827C";
	setAttr ".c" -type "float3" 0.12 0.69999999 0.23 ;
createNode shadingEngine -n "GreenSG";
	rename -uid "9D217EFF-4123-367C-97F6-918752FE1B0A";
	setAttr ".ihi" 0;
	setAttr ".ro" yes;
createNode materialInfo -n "materialInfo1";
	rename -uid "A1B4017C-4BB9-E02F-50F2-498F1AEB54FA";
createNode script -n "uiConfigurationScriptNode";
	rename -uid "39501D47-44B8-B99D-7795-FC9E8241801C";
	setAttr ".b" -type "string" "// Maya Mel UI Configuration File.\n// No UI generated in batch mode.\n";
	setAttr ".st" 3;
createNode script -n "sceneConfigurationScriptNode";
	rename -uid "98A6114D-4DE6-617A-31F2-BB9248992F25";
	setAttr ".b" -type "string" "playbackOptions -min 1 -max 120 -ast 1 -aet 200 ";
	setAttr ".st" 6;
select -ne :time1;
	setAttr ".o" 1;
	setAttr ".unw" 1;
select -ne :hardwareRenderingGlobals;
	setAttr ".otfna" -type "stringArray" 22 "NURBS Curves" "NURBS Surfaces" "Polygons" "Subdiv Surface" "Particles" "Particle Instance" "Fluids" "Strokes" "Image Planes" "UI" "Lights" "Cameras" "Locators" "Joints" "IK Handles" "Deformers" "Motion Trails" "Components" "Hair Systems" "Follicles" "Misc. UI" "Ornaments"  ;
	setAttr ".otfva" -type "Int32Array" 22 0 1 1 1 1 1
		 1 1 1 0 0 0 0 0 0 0 0 0
		 0 0 0 0 ;
	setAttr ".fprt" yes;
select -ne :renderPartition;
	setAttr -s 3 ".st";
select -ne :renderGlobalsList1;
select -ne :defaultShaderList1;
	setAttr -s 6 ".s";
select -ne :postProcessList1;
	setAttr -s 2 ".p";
select -ne :defaultRenderingList1;
select -ne :initialShadingGroup;
	setAttr ".ro" yes;
select -ne :initialParticleSE;
	setAttr ".ro" yes;
select -ne :defaultRenderGlobals;
	addAttr -ci true -h true -sn "dss" -ln "defaultSurfaceShader" -dt "string";
	setAttr ".dss" -type "string" "lambert1";
select -ne :defaultResolution;
	setAttr ".pa" 1;
select -ne :hardwareRenderGlobals;
	setAttr ".ctrs" 256;
	setAttr ".btrs" 512;
relationship "link" ":lightLinker1" ":initialShadingGroup.message" ":defaultLightSet.message";
relationship "link" ":lightLinker1" ":initialParticleSE.message" ":defaultLightSet.message";
relationship "link" ":lightLinker1" "GreenSG.message" ":defaultLightSet.message";
relationship "shadowLink" ":lightLinker1" ":initialShadingGroup.message" ":defaultLightSet.message";
relationship "shadowLink" ":lightLinker1" ":initialParticleSE.message" ":defaultLightSet.message";
relationship "shadowLink" ":lightLinker1" "GreenSG.message" ":defaultLightSet.message";
connectAttr "layerManager.dli[0]" "defaultLayer.id";
connectAttr "renderLayerManager.rlmi[0]" "defaultRenderLayer.rlid";
connectAttr "Green.oc" "GreenSG.ss";
connectAttr "RoundShape.iog" "GreenSG.dsm" -na;
connectAttr "GreenSG.msg" "materialInfo1.sg";
connectAttr "GreenSG.pa" ":renderPartition.st" -na;
connectAttr "Green.msg" ":defaultShaderList1.s" -na;
connectAttr "defaultRenderLayer.msg" ":defaultRenderingList1.r" -na;
// End of wupai-maya-sphere.ma
